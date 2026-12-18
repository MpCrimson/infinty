use super::*;
use ed25519_dalek::{Signer, SigningKey};
use soroban_sdk::{
    contract, contractimpl,
    testutils::{Address as _, Ledger},
    token::{StellarAssetClient, TokenClient},
    vec, Address, BytesN, Env,
};

/// Mock token that fails transfer to one blocked recipient so we can test Push-Transfer DoS -> Claimable fallback.
#[contract]
pub struct FlakyToken;

#[contractimpl]
impl FlakyToken {
    pub fn init(env: Env, blocked: Address) {
        env.storage().instance().set(&symbol_short!("blk"), &blocked);
    }
    pub fn mint(env: Env, to: Address, amount: i128) {
        let cur: i128 = env.storage().persistent().get(&to).unwrap_or(0);
        env.storage().persistent().set(&to, &(cur + amount));
    }
    pub fn balance(env: Env, who: Address) -> i128 {
        env.storage().persistent().get(&who).unwrap_or(0)
    }
    pub fn unblock(env: Env) {
        env.storage().instance().remove(&symbol_short!("blk"));
    }
    pub fn transfer(env: Env, from: Address, to: Address, amount: i128) {
        if let Some(blk) = env
            .storage()
            .instance()
            .get::<_, Address>(&symbol_short!("blk"))
        {
            if to == blk {
                panic!("recipient has no trustline");
            }
        }
        let fb: i128 = env.storage().persistent().get(&from).unwrap_or(0);
        assert!(fb >= amount, "insufficient");
        env.storage().persistent().set(&from, &(fb - amount));
        let tb: i128 = env.storage().persistent().get(&to).unwrap_or(0);
        env.storage().persistent().set(&to, &(tb + amount));
    }
}

struct Fixture<'a> {
    env: Env,
    admin: Address,
    attester_sk: SigningKey,
    contract_id: Address,
    client: MuxRouteClient<'a>,
    token_id: Address,
    token: TokenClient<'a>,
    token_admin: StellarAssetClient<'a>,
}

fn setup<'a>() -> Fixture<'a> {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().with_mut(|l| {
        l.sequence_number = 1000;
        l.timestamp = 1_765_900_000;
    });

    let admin = Address::generate(&env);
    let sk = SigningKey::from_bytes(&[7u8; 32]);
    let pk_bytes = BytesN::from_array(&env, &sk.verifying_key().to_bytes());

    let contract_id = env.register(MuxRoute, (&admin, &pk_bytes));
    let client = MuxRouteClient::new(&env, &contract_id);

    let issuer = Address::generate(&env);
    let sac = env.register_stellar_asset_contract_v2(issuer);
    let token_id = sac.address();
    let token = TokenClient::new(&env, &token_id);
    let token_admin = StellarAssetClient::new(&env, &token_id);

    Fixture {
        env,
        admin,
        attester_sk: sk,
        contract_id,
        client,
        token_id,
        token,
        token_admin,
    }
}

#[allow(clippy::too_many_arguments)]
fn sign_sweep(
    f: &Fixture,
    sk: &SigningKey,
    tx_hash: &BytesN<32>,
    event_index: u32,
    tx_ledger: u32,
    tx_timestamp: u64,
    mux_id: u64,
    from: &Address,
    token: &Address,
    amount: i128,
    expiry_ts: u64,
) -> BytesN<64> {
    let digest = f.env.as_contract(&f.contract_id, || {
        build_sweep_digest(
            &f.env,
            tx_hash,
            event_index,
            tx_ledger,
            tx_timestamp,
            mux_id,
            from,
            token,
            amount,
            expiry_ts,
        )
    });
    let sig = sk.sign(&digest.to_array());
    BytesN::from_array(&f.env, &sig.to_bytes())
}

#[test]
fn split_happy_path_with_dust_rounding() {
    let f = setup();
    let owner = Address::generate(&f.env);
    let payer = Address::generate(&f.env);
    let a = Address::generate(&f.env);
    let b = Address::generate(&f.env);
    let c = Address::generate(&f.env);

    let shares = vec![
        &f.env,
        Share {
            recipient: a.clone(),
            bps: 3333,
        },
        Share {
            recipient: b.clone(),
            bps: 3333,
        },
        Share {
            recipient: c.clone(),
            bps: 3334,
        },
    ];
    let id = f
        .client
        .create_route(&owner, &f.token_id, &RouteKind::Split(shares), &0, &0);
    assert_eq!(id, 1);

    // 100 stroops -> 33 + 33 + 33 = 99, dust = 1 goes to first recipient (a = 34).
    f.token_admin.mint(&payer, &100);
    f.client.deposit_and_route(&payer, &id, &100);

    assert_eq!(f.token.balance(&a), 34);
    assert_eq!(f.token.balance(&b), 33);
    assert_eq!(f.token.balance(&c), 33);
    assert_eq!(f.token.balance(&f.contract_id), 0);
    assert_eq!(f.client.get_route(&id).total_routed, 100);
}

#[test]
fn waterfall_fills_cap_then_splits_overflow() {
    let f = setup();
    let owner = Address::generate(&f.env);
    let payer = Address::generate(&f.env);
    let investor = Address::generate(&f.env);
    let artist = Address::generate(&f.env);
    let platform = Address::generate(&f.env);

    let overflow = vec![
        &f.env,
        Share {
            recipient: artist.clone(),
            bps: 8000,
        },
        Share {
            recipient: platform.clone(),
            bps: 2000,
        },
    ];
    let id = f.client.create_route(
        &owner,
        &f.token_id,
        &RouteKind::Waterfall(WaterfallConfig {
            primary: investor.clone(),
            cap: 500,
            paid: 0,
            overflow,
        }),
        &0,
        &0,
    );

    f.token_admin.mint(&payer, &800);
    // Deposit 1: 300 -> all 300 to investor (300/500).
    f.client.deposit_and_route(&payer, &id, &300);
    assert_eq!(f.token.balance(&investor), 300);
    assert_eq!(f.token.balance(&artist), 0);

    // Deposit 2: 300 -> 200 finishes investor cap (500/500), 100 overflows 80/20.
    f.client.deposit_and_route(&payer, &id, &300);
    assert_eq!(f.token.balance(&investor), 500);
    assert_eq!(f.token.balance(&artist), 80);
    assert_eq!(f.token.balance(&platform), 20);

    // Deposit 3: 200 -> 100% overflow 80/20.
    f.client.deposit_and_route(&payer, &id, &200);
    assert_eq!(f.token.balance(&investor), 500);
    assert_eq!(f.token.balance(&artist), 240);
    assert_eq!(f.token.balance(&platform), 60);
}

#[test]
fn adversarial_validation_rejects_bad_routes() {
    let f = setup();
    let owner = Address::generate(&f.env);
    let a = Address::generate(&f.env);
    let b = Address::generate(&f.env);

    // Wrong bps sum
    let bad_bps = vec![
        &f.env,
        Share {
            recipient: a.clone(),
            bps: 9000,
        },
    ];
    assert_eq!(
        f.client
            .try_create_route(&owner, &f.token_id, &RouteKind::Split(bad_bps), &0, &0),
        Err(Ok(MuxError::InvalidBpsSum))
    );

    // Duplicate recipient
    let dup = vec![
        &f.env,
        Share {
            recipient: a.clone(),
            bps: 5000,
        },
        Share {
            recipient: a.clone(),
            bps: 5000,
        },
    ];
    assert_eq!(
        f.client
            .try_create_route(&owner, &f.token_id, &RouteKind::Split(dup), &0, &0),
        Err(Ok(MuxError::DuplicateRecipient))
    );

    // Self-recipient (contract address)
    let self_rec = vec![
        &f.env,
        Share {
            recipient: f.contract_id.clone(),
            bps: 5000,
        },
        Share {
            recipient: b.clone(),
            bps: 5000,
        },
    ];
    assert_eq!(
        f.client
            .try_create_route(&owner, &f.token_id, &RouteKind::Split(self_rec), &0, &0),
        Err(Ok(MuxError::SelfRecipientNotAllowed))
    );

    // Empty recipients
    let empty: Vec<Share> = Vec::new(&f.env);
    assert_eq!(
        f.client
            .try_create_route(&owner, &f.token_id, &RouteKind::Split(empty), &0, &0),
        Err(Ok(MuxError::InvalidRecipients))
    );
}

#[test]
fn adversarial_underpayment_and_expired_deadline_rejected_on_checkout() {
    let f = setup();
    let owner = Address::generate(&f.env);
    let payer = Address::generate(&f.env);
    let a = Address::generate(&f.env);

    let deadline = f.env.ledger().timestamp() + 100;
    let id = f.client.create_route(
        &owner,
        &f.token_id,
        &RouteKind::Split(vec![
            &f.env,
            Share {
                recipient: a.clone(),
                bps: 10_000,
            },
        ]),
        &50,
        &deadline,
    );

    f.token_admin.mint(&payer, &100);
    // Zero amount
    assert_eq!(
        f.client.try_deposit_and_route(&payer, &id, &0),
        Err(Ok(MuxError::InvalidAmount))
    );
    // Below min_amount
    assert_eq!(
        f.client.try_deposit_and_route(&payer, &id, &49),
        Err(Ok(MuxError::BelowMinAmount))
    );
    // Past deadline
    f.env.ledger().with_mut(|l| l.timestamp = deadline + 1);
    assert_eq!(
        f.client.try_deposit_and_route(&payer, &id, &50),
        Err(Ok(MuxError::DeadlineExpired))
    );
}

#[test]
fn adversarial_push_dos_falls_back_to_claimable_and_protects_solvency() {
    let f = setup();
    let owner = Address::generate(&f.env);
    let payer = Address::generate(&f.env);
    let good = Address::generate(&f.env);
    let broken = Address::generate(&f.env);

    // Deploy FlakyToken that panics on transfer to `broken` (simulating missing trustline).
    let flaky_id = f.env.register(FlakyToken, ());
    let flaky = FlakyTokenClient::new(&f.env, &flaky_id);
    flaky.init(&broken);

    let shares = vec![
        &f.env,
        Share {
            recipient: good.clone(),
            bps: 8000,
        },
        Share {
            recipient: broken.clone(),
            bps: 2000,
        },
    ];
    let id = f
        .client
        .create_route(&owner, &flaky_id, &RouteKind::Split(shares), &0, &0);

    flaky.mint(&payer, &1000);
    // Must NOT revert! Good gets 800 immediately, broken gets 200 in Claimable.
    f.client.deposit_and_route(&payer, &id, &1000);
    assert_eq!(flaky.balance(&good), 800);
    assert_eq!(flaky.balance(&broken), 0);
    assert_eq!(f.client.get_claimable(&broken, &flaky_id), 200);
    assert_eq!(f.client.get_total_claimable(&flaky_id), 200);

    // Adversarial: compromised attester tries to sweep the 200 reserved Claimable balance!
    f.env.ledger().with_mut(|l| l.sequence_number += 1);
    let tx_hash = BytesN::from_array(&f.env, &[9u8; 32]);
    let tx_ledger = f.env.ledger().sequence();
    let tx_ts = f.env.ledger().timestamp();
    let expiry = tx_ts + 300;
    let sig = sign_sweep(
        &f,
        &f.attester_sk,
        &tx_hash,
        0,
        tx_ledger,
        tx_ts,
        id,
        &payer,
        &flaky_id,
        200,
        expiry,
    );
    assert_eq!(
        f.client.try_sweep_muxed(
            &tx_hash, &0, &tx_ledger, &tx_ts, &id, &payer, &200, &expiry, &sig
        ),
        Err(Ok(MuxError::InsufficientSweepableBalance))
    );

    // Once recipient fixes trustline, they claim their 200 cleanly.
    flaky.unblock();
    let claimed = f.client.claim(&broken, &flaky_id);
    assert_eq!(claimed, 200);
    assert_eq!(flaky.balance(&broken), 200);
    assert_eq!(f.client.get_claimable(&broken, &flaky_id), 0);
    assert_eq!(f.client.get_total_claimable(&flaky_id), 0);
}

#[test]
fn sweep_muxed_multi_op_and_replay_and_snipe_and_deadline_guards() {
    let f = setup();
    let owner = Address::generate(&f.env);
    let payer = Address::generate(&f.env);
    let a = Address::generate(&f.env);
    let b = Address::generate(&f.env);

    let deadline = f.env.ledger().timestamp() + 100;
    let id = f.client.create_route(
        &owner,
        &f.token_id,
        &RouteKind::Split(vec![
            &f.env,
            Share {
                recipient: a.clone(),
                bps: 7000,
            },
            Share {
                recipient: b.clone(),
                bps: 3000,
            },
        ]),
        &50,
        &deadline,
    );

    // Simulate 2 raw CAP-84 W... transfers in the SAME tx_hash on the ledger AFTER route creation
    // (event_index 0 = 100, event_index 1 = 200) plus an underpayment (event_index 2 = 20 -> auto-refund).
    f.env.ledger().with_mut(|l| l.sequence_number += 1);
    f.token_admin.mint(&f.contract_id, &320);

    let tx_hash = BytesN::from_array(&f.env, &[42u8; 32]);
    let tx_ledger = f.env.ledger().sequence();
    let tx_ts = f.env.ledger().timestamp(); // On time!

    // Advance clock PAST deadline before sweeping: on-time deposit MUST STILL ROUTE (checks tx_timestamp, not now).
    f.env.ledger().with_mut(|l| l.timestamp = deadline + 50);
    let expiry = f.env.ledger().timestamp() + 300;

    let sig0 = sign_sweep(
        &f,
        &f.attester_sk,
        &tx_hash,
        0,
        tx_ledger,
        tx_ts,
        id,
        &payer,
        &f.token_id,
        100,
        expiry,
    );
    f.client
        .sweep_muxed(&tx_hash, &0, &tx_ledger, &tx_ts, &id, &payer, &100, &expiry, &sig0);
    assert_eq!(f.token.balance(&a), 70);
    assert_eq!(f.token.balance(&b), 30);

    // Replay of (tx_hash, 0) MUST FAIL.
    assert_eq!(
        f.client.try_sweep_muxed(
            &tx_hash, &0, &tx_ledger, &tx_ts, &id, &payer, &100, &expiry, &sig0
        ),
        Err(Ok(MuxError::AlreadySwept))
    );

    // Same tx_hash, event_index = 1 MUST SUCCEED independently!
    let sig1 = sign_sweep(
        &f,
        &f.attester_sk,
        &tx_hash,
        1,
        tx_ledger,
        tx_ts,
        id,
        &payer,
        &f.token_id,
        200,
        expiry,
    );
    f.client
        .sweep_muxed(&tx_hash, &1, &tx_ledger, &tx_ts, &id, &payer, &200, &expiry, &sig1);
    assert_eq!(f.token.balance(&a), 210);
    assert_eq!(f.token.balance(&b), 90);

    // Same tx_hash, event_index = 2 (amount 20 < min_amount 50) -> auto-refunds to payer!
    let sig2 = sign_sweep(
        &f,
        &f.attester_sk,
        &tx_hash,
        2,
        tx_ledger,
        tx_ts,
        id,
        &payer,
        &f.token_id,
        20,
        expiry,
    );
    f.client
        .sweep_muxed(&tx_hash, &2, &tx_ledger, &tx_ts, &id, &payer, &20, &expiry, &sig2);
    assert_eq!(f.token.balance(&payer), 20);

    // Adversarial: same-ledger deposit snipe (tx_ledger == created_ledger) MUST FAIL.
    let same_ledger = tx_ledger - 1;
    let sig_snipe = sign_sweep(
        &f,
        &f.attester_sk,
        &tx_hash,
        3,
        same_ledger,
        tx_ts,
        id,
        &payer,
        &f.token_id,
        10,
        expiry,
    );
    assert_eq!(
        f.client.try_sweep_muxed(
            &tx_hash,
            &3,
            &same_ledger,
            &tx_ts,
            &id,
            &payer,
            &10,
            &expiry,
            &sig_snipe
        ),
        Err(Ok(MuxError::DepositBeforeRouteCreated))
    );

    // Adversarial: deposit older than MAX_SWEEP_AGE_LEDGERS MUST FAIL even with fresh signature.
    f.env
        .ledger()
        .with_mut(|l| l.sequence_number = tx_ledger + MAX_SWEEP_AGE_LEDGERS + 1);
    let sig_old = sign_sweep(
        &f,
        &f.attester_sk,
        &tx_hash,
        4,
        tx_ledger,
        tx_ts,
        id,
        &payer,
        &f.token_id,
        10,
        expiry,
    );
    assert_eq!(
        f.client.try_sweep_muxed(
            &tx_hash, &4, &tx_ledger, &tx_ts, &id, &payer, &10, &expiry, &sig_old
        ),
        Err(Ok(MuxError::DepositTooOld))
    );
}

#[test]
#[should_panic]
fn adversarial_forged_attester_signature_panics() {
    let f = setup();
    let owner = Address::generate(&f.env);
    let payer = Address::generate(&f.env);
    let a = Address::generate(&f.env);

    let id = f.client.create_route(
        &owner,
        &f.token_id,
        &RouteKind::Split(vec![
            &f.env,
            Share {
                recipient: a,
                bps: 10_000,
            },
        ]),
        &0,
        &0,
    );
    f.token_admin.mint(&f.contract_id, &100);

    f.env.ledger().with_mut(|l| l.sequence_number += 1);
    let attacker_sk = SigningKey::from_bytes(&[99u8; 32]);
    let tx_hash = BytesN::from_array(&f.env, &[1u8; 32]);
    let tx_ledger = f.env.ledger().sequence();
    let tx_ts = f.env.ledger().timestamp();
    let expiry = tx_ts + 300;
    let bad_sig = sign_sweep(
        &f,
        &attacker_sk,
        &tx_hash,
        0,
        tx_ledger,
        tx_ts,
        id,
        &payer,
        &f.token_id,
        100,
        expiry,
    );
    f.client.sweep_muxed(
        &tx_hash, &0, &tx_ledger, &tx_ts, &id, &payer, &100, &expiry, &bad_sig,
    );
}

#[test]
fn pause_sweeps_blocks_path_b_only() {
    let f = setup();
    let owner = Address::generate(&f.env);
    let payer = Address::generate(&f.env);
    let a = Address::generate(&f.env);

    let id = f.client.create_route(
        &owner,
        &f.token_id,
        &RouteKind::Split(vec![
            &f.env,
            Share {
                recipient: a.clone(),
                bps: 10_000,
            },
        ]),
        &0,
        &0,
    );

    f.client.set_sweeps_paused(&true);

    let tx_hash = BytesN::from_array(&f.env, &[3u8; 32]);
    let tx_ledger = f.env.ledger().sequence();
    let tx_ts = f.env.ledger().timestamp();
    let expiry = tx_ts + 300;
    let sig = sign_sweep(
        &f,
        &f.attester_sk,
        &tx_hash,
        0,
        tx_ledger,
        tx_ts,
        id,
        &payer,
        &f.token_id,
        100,
        expiry,
    );
    assert_eq!(
        f.client.try_sweep_muxed(
            &tx_hash, &0, &tx_ledger, &tx_ts, &id, &payer, &100, &expiry, &sig
        ),
        Err(Ok(MuxError::SweepsPaused))
    );

    // Trustless Path A (deposit_and_route) still works while sweeps are paused!
    f.token_admin.mint(&payer, &100);
    f.client.deposit_and_route(&payer, &id, &100);
    assert_eq!(f.token.balance(&a), 100);
}

#[allow(clippy::too_many_arguments)]
fn sign_stray(
    f: &Fixture,
    sk: &SigningKey,
    tx_hash: &BytesN<32>,
    event_index: u32,
    tx_ledger: u32,
    mux_id: u64,
    from: &Address,
    token: &Address,
    amount: i128,
    expiry_ts: u64,
) -> BytesN<64> {
    let digest = f.env.as_contract(&f.contract_id, || {
        build_stray_digest(
            &f.env,
            tx_hash,
            event_index,
            tx_ledger,
            mux_id,
            from,
            token,
            amount,
            expiry_ts,
        )
    });
    let sig = sk.sign(&digest.to_array());
    BytesN::from_array(&f.env, &sig.to_bytes())
}

fn make_muxed_contract(env: &Env, contract: &Address, id: u64) -> MuxedAddress {
    use soroban_sdk::{xdr, TryFromVal};
    let sc_val = xdr::ScVal::try_from(contract).unwrap();
    let contract_id = match sc_val {
        xdr::ScVal::Address(xdr::ScAddress::Contract(cid)) => cid,
        _ => panic!("expected contract address"),
    };
    let muxed_val = xdr::ScVal::Address(xdr::ScAddress::MuxedContract(xdr::MuxedContract {
        contract_id,
        id,
    }));
    MuxedAddress::try_from_val(env, &muxed_val).unwrap()
}

#[test]
fn deposit_to_muxed_parses_cap84_onchain_and_rejects_spoofed_addresses() {
    let f = setup();
    let owner = Address::generate(&f.env);
    let payer = Address::generate(&f.env);
    let a = Address::generate(&f.env);
    let b = Address::generate(&f.env);

    let id = f.client.create_route(
        &owner,
        &f.token_id,
        &RouteKind::Split(vec![
            &f.env,
            Share {
                recipient: a.clone(),
                bps: 8000,
            },
            Share {
                recipient: b.clone(),
                bps: 2000,
            },
        ]),
        &0,
        &0,
    );

    f.token_admin.mint(&payer, &1000);

    // 1. Valid CAP-84 W... MuxedAddress for this contract + mux_id = 1 succeeds!
    let valid_w = make_muxed_contract(&f.env, &f.contract_id, id);
    f.client.deposit_to_muxed(&payer, &valid_w, &1000);
    assert_eq!(f.token.balance(&a), 800);
    assert_eq!(f.token.balance(&b), 200);

    // 2. Adversarial: plain non-muxed C... address (no id) MUST FAIL!
    let plain_c = MuxedAddress::from(f.contract_id.clone());
    assert_eq!(
        f.client.try_deposit_to_muxed(&payer, &plain_c, &100),
        Err(Ok(MuxError::InvalidMuxedAddress))
    );

    // 3. Adversarial: W... address belonging to a DIFFERENT contract MUST FAIL!
    let other_contract = f.env.register(FlakyToken, ());
    let wrong_w = make_muxed_contract(&f.env, &other_contract, id);
    assert_eq!(
        f.client.try_deposit_to_muxed(&payer, &wrong_w, &100),
        Err(Ok(MuxError::InvalidMuxedAddress))
    );
}

#[test]
fn refund_stray_recovers_nonexistent_and_pre_creation_and_blocks_active_route() {
    let f = setup();
    let owner = Address::generate(&f.env);
    let sender = Address::generate(&f.env);
    let a = Address::generate(&f.env);

    // Advance ledger to 1005 and create Route #1 (created_ledger = 1005).
    f.env.ledger().with_mut(|l| l.sequence_number = 1005);
    let id1 = f.client.create_route(
        &owner,
        &f.token_id,
        &RouteKind::Split(vec![
            &f.env,
            Share {
                recipient: a,
                bps: 10_000,
            },
        ]),
        &0,
        &0,
    );
    assert_eq!(id1, 1);

    // Contract holds 250 tokens from stray sends (100 to #999, 150 pre-creation to #1 at ledger 1000).
    f.token_admin.mint(&f.contract_id, &250);
    let expiry = f.env.ledger().timestamp() + 300;

    // 1. Stray deposit to non-existent mux_id = 999 -> refunds cleanly to sender!
    let tx999 = BytesN::from_array(&f.env, &[99u8; 32]);
    let sig999 = sign_stray(
        &f,
        &f.attester_sk,
        &tx999,
        0,
        1005,
        999,
        &sender,
        &f.token_id,
        100,
        expiry,
    );
    f.client.refund_stray(
        &tx999, &0, &1005, &f.token_id, &999, &sender, &100, &expiry, &sig999,
    );
    assert_eq!(f.token.balance(&sender), 100);

    // Replay of stray refund MUST FAIL.
    assert_eq!(
        f.client.try_refund_stray(
            &tx999, &0, &1005, &f.token_id, &999, &sender, &100, &expiry, &sig999,
        ),
        Err(Ok(MuxError::AlreadySwept))
    );

    // 2. Pre-creation deposit to #1 (tx_ledger 1000 < created_ledger 1005) -> STILL refunds cleanly (anti-griefing)!
    let tx_pre = BytesN::from_array(&f.env, &[88u8; 32]);
    let sig_pre = sign_stray(
        &f,
        &f.attester_sk,
        &tx_pre,
        0,
        1000,
        1,
        &sender,
        &f.token_id,
        150,
        expiry,
    );
    f.client.refund_stray(
        &tx_pre, &0, &1000, &f.token_id, &1, &sender, &150, &expiry, &sig_pre,
    );
    assert_eq!(f.token.balance(&sender), 250);

    // 3. Adversarial: trying to refund_stray an ACTIVE route deposit (tx_ledger 1006 > created_ledger 1005, matching token) MUST FAIL!
    f.env.ledger().with_mut(|l| l.sequence_number = 1006);
    let tx_active = BytesN::from_array(&f.env, &[77u8; 32]);
    let sig_active = sign_stray(
        &f,
        &f.attester_sk,
        &tx_active,
        0,
        1006,
        1,
        &sender,
        &f.token_id,
        50,
        expiry,
    );
    assert_eq!(
        f.client.try_refund_stray(
            &tx_active,
            &0,
            &1006,
            &f.token_id,
            &1,
            &sender,
            &50,
            &expiry,
            &sig_active,
        ),
        Err(Ok(MuxError::RouteAlreadyActive))
    );
}

#[test]
#[should_panic]
fn adversarial_cross_function_sweep_sig_cannot_replay_on_refund_stray() {
    let f = setup();
    let sender = Address::generate(&f.env);
    f.token_admin.mint(&f.contract_id, &100);

    let tx_hash = BytesN::from_array(&f.env, &[55u8; 32]);
    let tx_ledger = f.env.ledger().sequence();
    let tx_ts = f.env.ledger().timestamp();
    let expiry = tx_ts + 300;

    // Sign with sweep_muxed domain ("MUXROUTE_V1"), then try submitting to refund_stray ("MUXROUTE_STRAY_V1")!
    let sweep_sig = sign_sweep(
        &f,
        &f.attester_sk,
        &tx_hash,
        0,
        tx_ledger,
        tx_ts,
        999,
        &sender,
        &f.token_id,
        100,
        expiry,
    );
    f.client.refund_stray(
        &tx_hash,
        &0,
        &tx_ledger,
        &f.token_id,
        &999,
        &sender,
        &100,
        &expiry,
        &sweep_sig,
    );
}

#[test]
fn adversarial_admin_attester_rotation_invalidates_old_key() {
    let f = setup();
    let _ = &f.admin;
    let owner = Address::generate(&f.env);
    let sender = Address::generate(&f.env);
    let a = Address::generate(&f.env);

    let id = f.client.create_route(
        &owner,
        &f.token_id,
        &RouteKind::Split(vec![
            &f.env,
            Share {
                recipient: a.clone(),
                bps: 10_000,
            },
        ]),
        &0,
        &0,
    );
    f.token_admin.mint(&f.contract_id, &100);

    // Rotate attester to a brand-new keypair
    let new_sk = SigningKey::from_bytes(&[12u8; 32]);
    let new_pk = BytesN::from_array(&f.env, &new_sk.verifying_key().to_bytes());
    f.client.set_attester(&new_pk);

    f.env.ledger().with_mut(|l| l.sequence_number += 1);
    let tx_hash = BytesN::from_array(&f.env, &[19u8; 32]);
    let tx_ledger = f.env.ledger().sequence();
    let tx_ts = f.env.ledger().timestamp();
    let expiry = tx_ts + 300;

    // New key succeeds cleanly
    let good_sig = sign_sweep(
        &f, &new_sk, &tx_hash, 0, tx_ledger, tx_ts, id, &sender, &f.token_id, 100, expiry,
    );
    f.client.sweep_muxed(
        &tx_hash, &0, &tx_ledger, &tx_ts, &id, &sender, &100, &expiry, &good_sig,
    );
    assert_eq!(f.token.balance(&a), 100);
}

#[test]
#[should_panic]
fn adversarial_old_attester_key_panics_after_rotation() {
    let f = setup();
    let owner = Address::generate(&f.env);
    let sender = Address::generate(&f.env);
    let a = Address::generate(&f.env);
    let id = f.client.create_route(
        &owner,
        &f.token_id,
        &RouteKind::Split(vec![
            &f.env,
            Share {
                recipient: a,
                bps: 10_000,
            },
        ]),
        &0,
        &0,
    );
    f.env.ledger().with_mut(|l| l.sequence_number += 1);
    f.token_admin.mint(&f.contract_id, &100);

    let new_sk = SigningKey::from_bytes(&[12u8; 32]);
    let new_pk = BytesN::from_array(&f.env, &new_sk.verifying_key().to_bytes());
    f.client.set_attester(&new_pk);

    let tx_hash = BytesN::from_array(&f.env, &[20u8; 32]);
    let tx_ledger = f.env.ledger().sequence();
    let tx_ts = f.env.ledger().timestamp();
    let expiry = tx_ts + 300;
    let old_sig = sign_sweep(
        &f, &f.attester_sk, &tx_hash, 0, tx_ledger, tx_ts, id, &sender, &f.token_id, 100, expiry,
    );
    f.client.sweep_muxed(
        &tx_hash, &0, &tx_ledger, &tx_ts, &id, &sender, &100, &expiry, &old_sig,
    );
}

#[test]
fn refund_stray_allows_wrong_token_on_active_route_and_same_ledger_snipe_protection() {
    let f = setup();
    let owner = Address::generate(&f.env);
    let sender = Address::generate(&f.env);
    let a = Address::generate(&f.env);

    // Route #1 pinned to f.token_id at ledger 1000.
    let id1 = f.client.create_route(
        &owner,
        &f.token_id,
        &RouteKind::Split(vec![
            &f.env,
            Share {
                recipient: a,
                bps: 10_000,
            },
        ]),
        &0,
        &0,
    );

    // Deploy a second token (e.g. USDC) and simulate sending it accidentally to active XLM Route #1 on ledger 1005.
    let other_issuer = Address::generate(&f.env);
    let other_sac = f.env.register_stellar_asset_contract_v2(other_issuer);
    let other_token_id = other_sac.address();
    let other_token = TokenClient::new(&f.env, &other_token_id);
    let other_admin = StellarAssetClient::new(&f.env, &other_token_id);

    f.env.ledger().with_mut(|l| l.sequence_number = 1005);
    other_admin.mint(&f.contract_id, &500);
    f.token_admin.mint(&f.contract_id, &100);

    let expiry = f.env.ledger().timestamp() + 300;

    // 1. Wrong-token send to active Route #1 MUST be refundable via refund_stray (never permanently locked).
    let tx_wrong = BytesN::from_array(&f.env, &[61u8; 32]);
    let sig_wrong = sign_stray(
        &f, &f.attester_sk, &tx_wrong, 0, 1005, id1, &sender, &other_token_id, 500, expiry,
    );
    f.client.refund_stray(
        &tx_wrong, &0, &1005, &other_token_id, &id1, &sender, &500, &expiry, &sig_wrong,
    );
    assert_eq!(other_token.balance(&sender), 500);

    // 2. Same-ledger deposit (tx_ledger == created_ledger == 1000) MUST still be refundable via refund_stray.
    let tx_same = BytesN::from_array(&f.env, &[62u8; 32]);
    let sig_same = sign_stray(
        &f, &f.attester_sk, &tx_same, 0, 1000, id1, &sender, &f.token_id, 100, expiry,
    );
    f.client.refund_stray(
        &tx_same, &0, &1000, &f.token_id, &id1, &sender, &100, &expiry, &sig_same,
    );
    assert_eq!(f.token.balance(&sender), 100);
}

#[test]
fn sweep_muxed_multi_token_same_tx_index_no_collision() {
    let f = setup();
    let owner = Address::generate(&f.env);
    let payer = Address::generate(&f.env);
    let a = Address::generate(&f.env);

    let other_issuer = Address::generate(&f.env);
    let other_sac = f.env.register_stellar_asset_contract_v2(other_issuer);
    let other_token_id = other_sac.address();
    let other_token = TokenClient::new(&f.env, &other_token_id);
    let other_admin = StellarAssetClient::new(&f.env, &other_token_id);

    let id1 = f.client.create_route(
        &owner,
        &f.token_id,
        &RouteKind::Split(vec![&f.env, Share { recipient: a.clone(), bps: 10_000 }]),
        &0,
        &0,
    );
    let id2 = f.client.create_route(
        &owner,
        &other_token_id,
        &RouteKind::Split(vec![&f.env, Share { recipient: a.clone(), bps: 10_000 }]),
        &0,
        &0,
    );

    f.env.ledger().with_mut(|l| l.sequence_number += 1);
    f.token_admin.mint(&f.contract_id, &100);
    other_admin.mint(&f.contract_id, &200);

    let tx_hash = BytesN::from_array(&f.env, &[73u8; 32]);
    let tx_ledger = f.env.ledger().sequence();
    let tx_ts = f.env.ledger().timestamp();
    let expiry = tx_ts + 300;

    // Even with identical (tx_hash, event_index = 0), different tokens do not collide in SweptEvent.
    let sig1 = sign_sweep(
        &f, &f.attester_sk, &tx_hash, 0, tx_ledger, tx_ts, id1, &payer, &f.token_id, 100, expiry,
    );
    f.client.sweep_muxed(
        &tx_hash, &0, &tx_ledger, &tx_ts, &id1, &payer, &100, &expiry, &sig1,
    );
    assert!(f.client.is_event_swept(&tx_hash, &f.token_id, &0));
    assert!(!f.client.is_event_swept(&tx_hash, &other_token_id, &0));

    let sig2 = sign_sweep(
        &f, &f.attester_sk, &tx_hash, 0, tx_ledger, tx_ts, id2, &payer, &other_token_id, 200, expiry,
    );
    f.client.sweep_muxed(
        &tx_hash, &0, &tx_ledger, &tx_ts, &id2, &payer, &200, &expiry, &sig2,
    );
    assert_eq!(f.token.balance(&a), 100);
    assert_eq!(other_token.balance(&a), 200);
}

/// Mock deflationary (fee-on-transfer) SEP-41 token that deducts 10% on every transfer.
#[contract]
pub struct FeeOnTransferToken;

#[contractimpl]
impl FeeOnTransferToken {
    pub fn mint(env: Env, to: Address, amount: i128) {
        let cur: i128 = env.storage().persistent().get(&to).unwrap_or(0);
        env.storage().persistent().set(&to, &(cur + amount));
    }
    pub fn balance(env: Env, who: Address) -> i128 {
        env.storage().persistent().get(&who).unwrap_or(0)
    }
    pub fn transfer(env: Env, from: Address, to: Address, amount: i128) {
        let fb: i128 = env.storage().persistent().get(&from).unwrap_or(0);
        assert!(fb >= amount, "insufficient");
        env.storage().persistent().set(&from, &(fb - amount));
        let net = amount - (amount / 10); // 10% burn fee
        let tb: i128 = env.storage().persistent().get(&to).unwrap_or(0);
        env.storage().persistent().set(&to, &(tb + net));
    }
}

#[test]
fn adversarial_fee_on_transfer_token_rejected_preserving_solvency() {
    let f = setup();
    let owner = Address::generate(&f.env);
    let payer = Address::generate(&f.env);
    let a = Address::generate(&f.env);

    let fot_id = f.env.register(FeeOnTransferToken, ());
    let fot = FeeOnTransferTokenClient::new(&f.env, &fot_id);
    fot.mint(&payer, &1000);

    let id = f.client.create_route(
        &owner,
        &fot_id,
        &RouteKind::Split(vec![&f.env, Share { recipient: a, bps: 10_000 }]),
        &0,
        &0,
    );

    assert_eq!(
        f.client.try_deposit_and_route(&payer, &id, &1000),
        Err(Ok(MuxError::UnexpectedTransferDelta))
    );
    assert_eq!(f.client.get_total_claimable(&fot_id), 0);
}

#[test]
#[should_panic]
fn adversarial_unauthorized_set_sweeps_paused_panics() {
    let env = Env::default();
    let admin = Address::generate(&env);
    let pk_bytes = BytesN::from_array(&env, &[1u8; 32]);
    let contract_id = env.register(MuxRoute, (&admin, &pk_bytes));
    let client = MuxRouteClient::new(&env, &contract_id);
    // No auth provided -> must panic on admin.require_auth()
    client.set_sweeps_paused(&true);
}

#[test]
#[should_panic]
fn adversarial_unauthorized_claim_panics() {
    let env = Env::default();
    let admin = Address::generate(&env);
    let pk_bytes = BytesN::from_array(&env, &[1u8; 32]);
    let contract_id = env.register(MuxRoute, (&admin, &pk_bytes));
    let client = MuxRouteClient::new(&env, &contract_id);
    let victim = Address::generate(&env);
    let token = Address::generate(&env);
    // No auth provided -> must panic on recipient.require_auth()
    client.claim(&victim, &token);
}
