use soroban_sdk::{contracterror, contractevent, contracttype, Address, BytesN, Symbol, Vec};

pub const BPS_DENOMINATOR: i128 = 10_000;
pub const MAX_RECIPIENTS: u32 = 10;

// ~30 days at 5s/ledger (518,400 ledgers) max age for sweeping a raw W... deposit.
// SweptEvent TTL is extended to >= 60 days (1,036,800 ledgers), so once a deposit
// passes MAX_SWEEP_AGE_LEDGERS it can never be swept again even if storage expires.
pub const MAX_SWEEP_AGE_LEDGERS: u32 = 518_400;
pub const SWEPT_EVENT_TTL_THRESHOLD: u32 = 900_000;
pub const SWEPT_EVENT_TTL_EXTEND: u32 = 1_036_800;

pub const PERSISTENT_TTL_THRESHOLD: u32 = 518_400;
pub const PERSISTENT_TTL_EXTEND: u32 = 1_036_800;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum MuxError {
    InvalidRecipients = 1,
    InvalidBpsSum = 2,
    DuplicateRecipient = 3,
    SelfRecipientNotAllowed = 4,
    InvalidAmount = 5,
    InvalidCap = 6,
    RouteNotFound = 7,
    BelowMinAmount = 8,
    DeadlineExpired = 9,
    SweepsPaused = 10,
    AttestationExpired = 11,
    DepositBeforeRouteCreated = 12,
    DepositTooOld = 13,
    AlreadySwept = 14,
    InsufficientSweepableBalance = 15,
    NothingToClaim = 16,
    MathOverflow = 17,
    InvalidMuxedAddress = 18,
    RouteAlreadyActive = 19,
    UnexpectedTransferDelta = 20,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Share {
    pub recipient: Address,
    pub bps: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WaterfallConfig {
    pub primary: Address,
    pub cap: i128,
    pub paid: i128,
    pub overflow: Vec<Share>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum RouteKind {
    Split(Vec<Share>),
    Waterfall(WaterfallConfig),
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct RouteConfig {
    pub id: u64,
    pub owner: Address,
    pub token: Address,
    pub kind: RouteKind,
    pub min_amount: i128,
    pub deadline_ts: u64,
    pub created_ledger: u32,
    pub total_routed: i128,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum DataKey {
    Admin,
    AttesterPubKey,
    SweepsPaused,
    NextId,
    Route(u64),
    Claimable(Address, Address),
    TotalClaimable(Address),
    SweptEvent(BytesN<32>, Address, u32),
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct RouteCreated {
    #[topic]
    pub mux_id: u64,
    pub owner: Address,
    pub token: Address,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PaymentRouted {
    #[topic]
    pub mux_id: u64,
    pub from: Address,
    pub token: Address,
    pub amount: i128,
    pub channel: Symbol,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PaymentRefunded {
    #[topic]
    pub mux_id: u64,
    pub from: Address,
    pub token: Address,
    pub amount: i128,
    pub tx_hash: BytesN<32>,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct FallbackCredited {
    #[topic]
    pub recipient: Address,
    pub token: Address,
    pub amount: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct FallbackClaimed {
    #[topic]
    pub recipient: Address,
    pub token: Address,
    pub amount: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct StrayRefunded {
    #[topic]
    pub mux_id: u64,
    pub from: Address,
    pub token: Address,
    pub amount: i128,
    pub tx_hash: BytesN<32>,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AttesterRotated {
    pub new_pubkey: BytesN<32>,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SweepsPausedChanged {
    pub paused: bool,
}
