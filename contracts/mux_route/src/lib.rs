#![no_std]

mod types;

use soroban_sdk::{
    contract, contractimpl, symbol_short, token, xdr::ToXdr, Address, Bytes, BytesN, Env,
    MuxedAddress, Vec,
};
pub use types::{
    AttesterRotated, DataKey, FallbackClaimed, FallbackCredited, MuxError, PaymentRefunded,
    PaymentRouted, RouteConfig, RouteCreated, RouteKind, Share, StrayRefunded,
    SweepsPausedChanged, WaterfallConfig, BPS_DENOMINATOR, MAX_RECIPIENTS, MAX_SWEEP_AGE_LEDGERS,
    PERSISTENT_TTL_EXTEND, PERSISTENT_TTL_THRESHOLD, SWEPT_EVENT_TTL_EXTEND,
    SWEPT_EVENT_TTL_THRESHOLD,
};

#[contract]
pub struct MuxRoute;

#[contractimpl]
impl MuxRoute {
    /// Atomic constructor: sets admin and initial Ed25519 attester public key at deploy time.
    pub fn __constructor(env: Env, admin: Address, attester_pubkey: BytesN<32>) {
        env.storage().instance().set(&DataKey::Admin, &admin);
        env.storage()
            .instance()
            .set(&DataKey::AttesterPubKey, &attester_pubkey);
        env.storage().instance().set(&DataKey::SweepsPaused, &false);
        env.storage().instance().set(&DataKey::NextId, &1u64);
        extend_instance_ttl(&env);
    }

    /// Creates an immutable programmable route pinned to a single token and returns its mux_id.
    pub fn create_route(
        env: Env,
        owner: Address,
        token: Address,
        kind: RouteKind,
        min_amount: i128,
        deadline_ts: u64,
    ) -> Result<u64, MuxError> {
        owner.require_auth();
        if min_amount < 0 {
            return Err(MuxError::InvalidAmount);
        }

        let self_addr = env.current_contract_address();
        validate_route_kind(&kind, &self_addr)?;

        let id: u64 = env
            .storage()
            .instance()
            .get(&DataKey::NextId)
            .unwrap_or(1u64);
        let next_id = id.checked_add(1).ok_or(MuxError::MathOverflow)?;
        env.storage().instance().set(&DataKey::NextId, &next_id);

        let config = RouteConfig {
            id,
            owner: owner.clone(),
            token: token.clone(),
            kind,
            min_amount,
            deadline_ts,
            created_ledger: env.ledger().sequence(),
            total_routed: 0,
        };

        let key = DataKey::Route(id);
        env.storage().persistent().set(&key, &config);
        env.storage()
            .persistent()
            .extend_ttl(&key, PERSISTENT_TTL_THRESHOLD, PERSISTENT_TTL_EXTEND);
        extend_instance_ttl(&env);

        RouteCreated {
            mux_id: id,
            owner,
            token,
        }
        .publish(&env);

        Ok(id)
    }

    /// Path A (100% trustless atomic checkout): pulls pinned token from payer and routes immediately.
    pub fn deposit_and_route(
        env: Env,
        from: Address,
        mux_id: u64,
        amount: i128,
    ) -> Result<(), MuxError> {
        execute_atomic_deposit(&env, from, mux_id, amount, symbol_short!("direct"))
    }

    /// Path A (Native CAP-84 W... address): parses MuxedAddress on-chain, checks target == self, and routes atomically.
    pub fn deposit_to_muxed(
        env: Env,
        from: Address,
        to: MuxedAddress,
        amount: i128,
    ) -> Result<(), MuxError> {
        if to.address() != env.current_contract_address() {
            return Err(MuxError::InvalidMuxedAddress);
        }
        let mux_id = to.id().ok_or(MuxError::InvalidMuxedAddress)?;
        execute_atomic_deposit(&env, from, mux_id, amount, symbol_short!("w_direct"))
    }

    /// Path B (direct CAP-84 W... transfer): sweeps a verified raw deposit event with replay & solvency guards.
    #[allow(clippy::too_many_arguments)]
    pub fn sweep_muxed(
        env: Env,
        tx_hash: BytesN<32>,
        event_index: u32,
        tx_ledger: u32,
        tx_timestamp: u64,
        mux_id: u64,
        from: Address,
        amount: i128,
        expiry_ts: u64,
        sig: BytesN<64>,
    ) -> Result<(), MuxError> {
        let paused: bool = env
            .storage()
            .instance()
            .get(&DataKey::SweepsPaused)
            .unwrap_or(false);
        if paused {
            return Err(MuxError::SweepsPaused);
        }
        if amount <= 0 {
            return Err(MuxError::InvalidAmount);
        }
        if env.ledger().timestamp() > expiry_ts {
            return Err(MuxError::AttestationExpired);
        }

        let mut route = load_route(&env, mux_id)?;
        // Strictly after creation ledger blocks same-ledger front-run sniping of sequential NextId.
        if tx_ledger <= route.created_ledger {
            return Err(MuxError::DepositBeforeRouteCreated);
        }

        let current_ledger = env.ledger().sequence();
        if tx_ledger > current_ledger {
            return Err(MuxError::DepositTooOld);
        }
        let max_valid_ledger = tx_ledger.saturating_add(MAX_SWEEP_AGE_LEDGERS);
        if current_ledger > max_valid_ledger {
            return Err(MuxError::DepositTooOld);
        }

        let swept_key = DataKey::SweptEvent(tx_hash.clone(), route.token.clone(), event_index);
        if env.storage().temporary().has(&swept_key) {
            return Err(MuxError::AlreadySwept);
        }

        // Verify domain-separated Ed25519 attestation over canonical XDR-encoded fields.
        let attester: BytesN<32> = env
            .storage()
            .instance()
            .get(&DataKey::AttesterPubKey)
            .expect("attester not initialized");
        let digest = build_sweep_digest(
            &env,
            &tx_hash,
            event_index,
            tx_ledger,
            tx_timestamp,
            mux_id,
            &from,
            &route.token,
            amount,
            expiry_ts,
        );
        env.crypto()
            .ed25519_verify(&attester, &Bytes::from_slice(&env, &digest.to_array()), &sig);

        // Solvency invariant: sweep can NEVER touch funds reserved in Claimable balances.
        let me = env.current_contract_address();
        let token_client = token::Client::new(&env, &route.token);
        let balance = token_client.balance(&me);
        let total_claimable = get_total_claimable_internal(&env, &route.token);
        let available = balance
            .checked_sub(total_claimable)
            .ok_or(MuxError::InsufficientSweepableBalance)?;
        if amount > available {
            return Err(MuxError::InsufficientSweepableBalance);
        }

        // Mark swept BEFORE any external transfers (CEI), TTL strictly > MAX_SWEEP_AGE_LEDGERS.
        env.storage().temporary().set(&swept_key, &true);
        env.storage().temporary().extend_ttl(
            &swept_key,
            SWEPT_EVENT_TTL_THRESHOLD,
            SWEPT_EVENT_TTL_EXTEND,
        );
        extend_instance_ttl(&env);

        // Evaluate guards against the deposit's actual tx_timestamp (never sweep time).
        let under_min = amount < route.min_amount;
        let past_deadline = route.deadline_ts != 0 && tx_timestamp > route.deadline_ts;

        if under_min || past_deadline {
            let mut refund = Vec::new(&env);
            refund.push_back((from.clone(), amount));
            distribute_with_fallback(&env, &route.token, &me, &refund)?;
            PaymentRefunded {
                mux_id,
                from,
                token: route.token,
                amount,
                tx_hash,
            }
            .publish(&env);
            return Ok(());
        }

        let payouts = compute_payouts_and_update(&env, &mut route, amount)?;
        save_route(&env, &route);
        distribute_with_fallback(&env, &route.token, &me, &payouts)?;

        PaymentRouted {
            mux_id,
            from,
            token: route.token,
            amount,
            channel: symbol_short!("muxed"),
        }
        .publish(&env);

        Ok(())
    }

    /// Stray-payment recovery: refunds a raw W... transfer sent to a non-existent (or not-yet-created) mux_id back to `from`.
    /// Anyone can trigger it; admin/owner can never redirect stray funds away from the original sender.
    #[allow(clippy::too_many_arguments)]
    pub fn refund_stray(
        env: Env,
        tx_hash: BytesN<32>,
        event_index: u32,
        tx_ledger: u32,
        token: Address,
        mux_id: u64,
        from: Address,
        amount: i128,
        expiry_ts: u64,
        sig: BytesN<64>,
    ) -> Result<(), MuxError> {
        let paused: bool = env
            .storage()
            .instance()
            .get(&DataKey::SweepsPaused)
            .unwrap_or(false);
        if paused {
            return Err(MuxError::SweepsPaused);
        }
        if amount <= 0 {
            return Err(MuxError::InvalidAmount);
        }
        if env.ledger().timestamp() > expiry_ts {
            return Err(MuxError::AttestationExpired);
        }

        // Block refund_stray only if Route(mux_id) was already live on a prior ledger AND matches pinned token.
        // Wrong-token transfers to active routes and pre/same-ledger transfers remain safely refundable.
        if let Some(route) = env
            .storage()
            .persistent()
            .get::<DataKey, RouteConfig>(&DataKey::Route(mux_id))
        {
            if tx_ledger > route.created_ledger && token == route.token {
                return Err(MuxError::RouteAlreadyActive);
            }
        }

        let current_ledger = env.ledger().sequence();
        if tx_ledger > current_ledger || current_ledger > tx_ledger.saturating_add(MAX_SWEEP_AGE_LEDGERS) {
            return Err(MuxError::DepositTooOld);
        }

        let swept_key = DataKey::SweptEvent(tx_hash.clone(), token.clone(), event_index);
        if env.storage().temporary().has(&swept_key) {
            return Err(MuxError::AlreadySwept);
        }

        // Separate domain prefix ("MUXROUTE_STRAY_V1") prevents cross-function signature replay with sweep_muxed.
        let attester: BytesN<32> = env
            .storage()
            .instance()
            .get(&DataKey::AttesterPubKey)
            .expect("attester not initialized");
        let digest = build_stray_digest(
            &env,
            &tx_hash,
            event_index,
            tx_ledger,
            mux_id,
            &from,
            &token,
            amount,
            expiry_ts,
        );
        env.crypto()
            .ed25519_verify(&attester, &Bytes::from_slice(&env, &digest.to_array()), &sig);

        // Solvency invariant: stray refund can NEVER touch reserved Claimable balances.
        let me = env.current_contract_address();
        let token_client = token::Client::new(&env, &token);
        let balance = token_client.balance(&me);
        let total_claimable = get_total_claimable_internal(&env, &token);
        let available = balance
            .checked_sub(total_claimable)
            .ok_or(MuxError::InsufficientSweepableBalance)?;
        if amount > available {
            return Err(MuxError::InsufficientSweepableBalance);
        }

        // CEI: mark event swept BEFORE transferring refund back to sender.
        env.storage().temporary().set(&swept_key, &true);
        env.storage().temporary().extend_ttl(
            &swept_key,
            SWEPT_EVENT_TTL_THRESHOLD,
            SWEPT_EVENT_TTL_EXTEND,
        );
        extend_instance_ttl(&env);

        let mut refund = Vec::new(&env);
        refund.push_back((from.clone(), amount));
        distribute_with_fallback(&env, &token, &me, &refund)?;

        StrayRefunded {
            mux_id,
            from,
            token,
            amount,
            tx_hash,
        }
        .publish(&env);

        Ok(())
    }

    /// Pull fallback: withdraws accumulated Claimable balance once recipient adds trustline / unfreezes.
    pub fn claim(env: Env, recipient: Address, token: Address) -> Result<i128, MuxError> {
        recipient.require_auth();

        let key = DataKey::Claimable(recipient.clone(), token.clone());
        let amount: i128 = env.storage().persistent().get(&key).unwrap_or(0);
        if amount <= 0 {
            return Err(MuxError::NothingToClaim);
        }

        // CEI: clear balance and decrement TotalClaimable before external transfer.
        env.storage().persistent().remove(&key);
        let total = get_total_claimable_internal(&env, &token);
        let new_total = total.checked_sub(amount).ok_or(MuxError::MathOverflow)?;
        set_total_claimable_internal(&env, &token, new_total);
        extend_instance_ttl(&env);

        let me = env.current_contract_address();
        let token_client = token::Client::new(&env, &token);
        token_client.transfer(&me, &recipient, &amount);

        FallbackClaimed {
            recipient,
            token,
            amount,
        }
        .publish(&env);

        Ok(amount)
    }

    pub fn set_attester(env: Env, new_pubkey: BytesN<32>) {
        let admin: Address = env
            .storage()
            .instance()
            .get(&DataKey::Admin)
            .expect("admin missing");
        admin.require_auth();
        env.storage()
            .instance()
            .set(&DataKey::AttesterPubKey, &new_pubkey);
        extend_instance_ttl(&env);
        AttesterRotated { new_pubkey }.publish(&env);
    }

    pub fn set_sweeps_paused(env: Env, paused: bool) {
        let admin: Address = env
            .storage()
            .instance()
            .get(&DataKey::Admin)
            .expect("admin missing");
        admin.require_auth();
        env.storage()
            .instance()
            .set(&DataKey::SweepsPaused, &paused);
        extend_instance_ttl(&env);
        SweepsPausedChanged { paused }.publish(&env);
    }

    pub fn is_event_swept(
        env: Env,
        tx_hash: BytesN<32>,
        token: Address,
        event_index: u32,
    ) -> bool {
        env.storage()
            .temporary()
            .has(&DataKey::SweptEvent(tx_hash, token, event_index))
    }

    pub fn get_route(env: Env, mux_id: u64) -> Result<RouteConfig, MuxError> {
        load_route(&env, mux_id)
    }

    pub fn get_claimable(env: Env, recipient: Address, token: Address) -> i128 {
        env.storage()
            .persistent()
            .get(&DataKey::Claimable(recipient, token))
            .unwrap_or(0)
    }

    pub fn get_total_claimable(env: Env, token: Address) -> i128 {
        get_total_claimable_internal(&env, &token)
    }

    pub fn get_route_count(env: Env) -> u64 {
        let next: u64 = env
            .storage()
            .instance()
            .get(&DataKey::NextId)
            .unwrap_or(1u64);
        next.saturating_sub(1)
    }
}

fn validate_shares(shares: &Vec<Share>, self_addr: &Address) -> Result<(), MuxError> {
    let len = shares.len();
    if len == 0 || len > MAX_RECIPIENTS {
        return Err(MuxError::InvalidRecipients);
    }
    let mut sum: i128 = 0;
    for i in 0..len {
        let s = shares.get(i).unwrap();
        if s.bps == 0 {
            return Err(MuxError::InvalidBpsSum);
        }
        if &s.recipient == self_addr {
            return Err(MuxError::SelfRecipientNotAllowed);
        }
        for j in (i + 1)..len {
            let other = shares.get(j).unwrap();
            if s.recipient == other.recipient {
                return Err(MuxError::DuplicateRecipient);
            }
        }
        sum = sum
            .checked_add(s.bps as i128)
            .ok_or(MuxError::MathOverflow)?;
    }
    if sum != BPS_DENOMINATOR {
        return Err(MuxError::InvalidBpsSum);
    }
    Ok(())
}

fn validate_route_kind(kind: &RouteKind, self_addr: &Address) -> Result<(), MuxError> {
    match kind {
        RouteKind::Split(shares) => validate_shares(shares, self_addr),
        RouteKind::Waterfall(wf) => {
            if wf.cap <= 0 || wf.paid != 0 {
                return Err(MuxError::InvalidCap);
            }
            if &wf.primary == self_addr {
                return Err(MuxError::SelfRecipientNotAllowed);
            }
            validate_shares(&wf.overflow, self_addr)
        }
    }
}

fn extend_instance_ttl(env: &Env) {
    env.storage()
        .instance()
        .extend_ttl(PERSISTENT_TTL_THRESHOLD, PERSISTENT_TTL_EXTEND);
}

fn load_route(env: &Env, mux_id: u64) -> Result<RouteConfig, MuxError> {
    let key = DataKey::Route(mux_id);
    let route: RouteConfig = env
        .storage()
        .persistent()
        .get(&key)
        .ok_or(MuxError::RouteNotFound)?;
    env.storage()
        .persistent()
        .extend_ttl(&key, PERSISTENT_TTL_THRESHOLD, PERSISTENT_TTL_EXTEND);
    Ok(route)
}

fn save_route(env: &Env, route: &RouteConfig) {
    let key = DataKey::Route(route.id);
    env.storage().persistent().set(&key, route);
    env.storage()
        .persistent()
        .extend_ttl(&key, PERSISTENT_TTL_THRESHOLD, PERSISTENT_TTL_EXTEND);
}

fn compute_split_payouts(
    env: &Env,
    shares: &Vec<Share>,
    amount: i128,
) -> Result<Vec<(Address, i128)>, MuxError> {
    let mut payouts: Vec<(Address, i128)> = Vec::new(env);
    let mut allocated: i128 = 0;
    let len = shares.len();

    for i in 0..len {
        let s = shares.get(i).unwrap();
        let part = amount
            .checked_mul(s.bps as i128)
            .ok_or(MuxError::MathOverflow)?
            .checked_div(BPS_DENOMINATOR)
            .ok_or(MuxError::MathOverflow)?;
        allocated = allocated.checked_add(part).ok_or(MuxError::MathOverflow)?;
        payouts.push_back((s.recipient, part));
    }

    // Assign any rounding dust (at most len - 1 stroops) to first recipient so 0 stroops stay trapped.
    let dust = amount
        .checked_sub(allocated)
        .ok_or(MuxError::MathOverflow)?;
    if dust > 0 {
        let (first_addr, first_amt) = payouts.get(0).unwrap();
        let updated = first_amt.checked_add(dust).ok_or(MuxError::MathOverflow)?;
        payouts.set(0, (first_addr, updated));
    }
    Ok(payouts)
}

fn compute_payouts_and_update(
    env: &Env,
    route: &mut RouteConfig,
    amount: i128,
) -> Result<Vec<(Address, i128)>, MuxError> {
    route.total_routed = route
        .total_routed
        .checked_add(amount)
        .ok_or(MuxError::MathOverflow)?;

    match &mut route.kind {
        RouteKind::Split(shares) => compute_split_payouts(env, shares, amount),
        RouteKind::Waterfall(wf) => {
            let remaining_cap = wf.cap.checked_sub(wf.paid).ok_or(MuxError::MathOverflow)?;
            let mut payouts: Vec<(Address, i128)> = Vec::new(env);

            if remaining_cap <= 0 {
                return compute_split_payouts(env, &wf.overflow, amount);
            }

            if amount <= remaining_cap {
                wf.paid = wf.paid.checked_add(amount).ok_or(MuxError::MathOverflow)?;
                payouts.push_back((wf.primary.clone(), amount));
                Ok(payouts)
            } else {
                wf.paid = wf.cap;
                let overflow_amt = amount
                    .checked_sub(remaining_cap)
                    .ok_or(MuxError::MathOverflow)?;
                payouts.push_back((wf.primary.clone(), remaining_cap));
                let rest = compute_split_payouts(env, &wf.overflow, overflow_amt)?;
                for i in 0..rest.len() {
                    payouts.push_back(rest.get(i).unwrap());
                }
                Ok(payouts)
            }
        }
    }
}

fn distribute_with_fallback(
    env: &Env,
    token_addr: &Address,
    me: &Address,
    payouts: &Vec<(Address, i128)>,
) -> Result<(), MuxError> {
    let token_client = token::Client::new(env, token_addr);

    for i in 0..payouts.len() {
        let (recipient, share_amt) = payouts.get(i).unwrap();
        if share_amt <= 0 {
            continue;
        }
        // Push payout; if recipient lacks trustline or reverts, credit Claimable fallback instead of DoS.
        let res = token_client.try_transfer(me, &recipient, &share_amt);
        if !matches!(res, Ok(Ok(()))) {
            credit_claimable(env, &recipient, token_addr, share_amt)?;
            FallbackCredited {
                recipient,
                token: token_addr.clone(),
                amount: share_amt,
            }
            .publish(env);
        }
    }
    Ok(())
}

fn credit_claimable(
    env: &Env,
    recipient: &Address,
    token_addr: &Address,
    delta: i128,
) -> Result<(), MuxError> {
    let key = DataKey::Claimable(recipient.clone(), token_addr.clone());
    let prev: i128 = env.storage().persistent().get(&key).unwrap_or(0);
    let next = prev.checked_add(delta).ok_or(MuxError::MathOverflow)?;
    env.storage().persistent().set(&key, &next);
    env.storage()
        .persistent()
        .extend_ttl(&key, PERSISTENT_TTL_THRESHOLD, PERSISTENT_TTL_EXTEND);

    let total = get_total_claimable_internal(env, token_addr);
    let next_total = total.checked_add(delta).ok_or(MuxError::MathOverflow)?;
    set_total_claimable_internal(env, token_addr, next_total);
    Ok(())
}

fn get_total_claimable_internal(env: &Env, token_addr: &Address) -> i128 {
    env.storage()
        .persistent()
        .get(&DataKey::TotalClaimable(token_addr.clone()))
        .unwrap_or(0)
}

fn set_total_claimable_internal(env: &Env, token_addr: &Address, val: i128) {
    let key = DataKey::TotalClaimable(token_addr.clone());
    env.storage().persistent().set(&key, &val);
    env.storage()
        .persistent()
        .extend_ttl(&key, PERSISTENT_TTL_THRESHOLD, PERSISTENT_TTL_EXTEND);
}

fn execute_atomic_deposit(
    env: &Env,
    from: Address,
    mux_id: u64,
    amount: i128,
    channel: soroban_sdk::Symbol,
) -> Result<(), MuxError> {
    from.require_auth();
    if amount <= 0 {
        return Err(MuxError::InvalidAmount);
    }

    let mut route = load_route(env, mux_id)?;
    if amount < route.min_amount {
        return Err(MuxError::BelowMinAmount);
    }
    if route.deadline_ts != 0 && env.ledger().timestamp() > route.deadline_ts {
        return Err(MuxError::DeadlineExpired);
    }

    let me = env.current_contract_address();
    let token_client = token::Client::new(env, &route.token);
    let bal_before = token_client.balance(&me);
    token_client.transfer(&from, &me, &amount);
    let bal_after = token_client.balance(&me);
    let received = bal_after
        .checked_sub(bal_before)
        .ok_or(MuxError::UnexpectedTransferDelta)?;
    if received != amount {
        return Err(MuxError::UnexpectedTransferDelta);
    }

    let payouts = compute_payouts_and_update(env, &mut route, amount)?;
    save_route(env, &route);
    extend_instance_ttl(env);
    distribute_with_fallback(env, &route.token, &me, &payouts)?;

    PaymentRouted {
        mux_id,
        from,
        token: route.token,
        amount,
        channel,
    }
    .publish(env);

    Ok(())
}

#[allow(clippy::too_many_arguments)]
pub fn build_stray_digest(
    env: &Env,
    tx_hash: &BytesN<32>,
    event_index: u32,
    tx_ledger: u32,
    mux_id: u64,
    from: &Address,
    token: &Address,
    amount: i128,
    expiry_ts: u64,
) -> BytesN<32> {
    let mut msg = Bytes::from_slice(env, b"MUXROUTE_STRAY_V1");
    msg.append(&Bytes::from_slice(env, &env.ledger().network_id().to_array()));
    msg.append(&env.current_contract_address().to_xdr(env));
    msg.append(&Bytes::from_slice(env, &tx_hash.to_array()));
    msg.append(&Bytes::from_slice(env, &event_index.to_be_bytes()));
    msg.append(&Bytes::from_slice(env, &tx_ledger.to_be_bytes()));
    msg.append(&Bytes::from_slice(env, &mux_id.to_be_bytes()));
    msg.append(&from.to_xdr(env));
    msg.append(&token.to_xdr(env));
    msg.append(&Bytes::from_slice(env, &amount.to_be_bytes()));
    msg.append(&Bytes::from_slice(env, &expiry_ts.to_be_bytes()));
    env.crypto().sha256(&msg).into()
}

#[allow(clippy::too_many_arguments)]
pub fn build_sweep_digest(
    env: &Env,
    tx_hash: &BytesN<32>,
    event_index: u32,
    tx_ledger: u32,
    tx_timestamp: u64,
    mux_id: u64,
    from: &Address,
    token: &Address,
    amount: i128,
    expiry_ts: u64,
) -> BytesN<32> {
    let mut msg = Bytes::from_slice(env, b"MUXROUTE_V1");
    msg.append(&Bytes::from_slice(env, &env.ledger().network_id().to_array()));
    msg.append(&env.current_contract_address().to_xdr(env));
    msg.append(&Bytes::from_slice(env, &tx_hash.to_array()));
    msg.append(&Bytes::from_slice(env, &event_index.to_be_bytes()));
    msg.append(&Bytes::from_slice(env, &tx_ledger.to_be_bytes()));
    msg.append(&Bytes::from_slice(env, &tx_timestamp.to_be_bytes()));
    msg.append(&Bytes::from_slice(env, &mux_id.to_be_bytes()));
    msg.append(&from.to_xdr(env));
    msg.append(&token.to_xdr(env));
    msg.append(&Bytes::from_slice(env, &amount.to_be_bytes()));
    msg.append(&Bytes::from_slice(env, &expiry_ts.to_be_bytes()));
    env.crypto().sha256(&msg).into()
}

#[cfg(test)]
mod test;
