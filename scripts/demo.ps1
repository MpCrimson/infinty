# Reproducible Testnet Verification Script for MuxRoute (Protocol 30 / CAP-84)
$ErrorActionPreference = "Stop"
$contractId = "CCA634SMJFPZ2WXTK2CFH2MHK6R4BIY4MPV5WFGHXNRB7H2CE3E62IGQ"
$readSource = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF"

Write-Output "=== 1. Running Soroban Unit & Adversarial Security Tests ==="
cargo test -- --nocapture
if ($LASTEXITCODE -ne 0) { throw "cargo test failed" }

Write-Output "=== 2. Querying Live Protocol 30 Testnet Routes ==="
stellar contract invoke --id $contractId --source-account $readSource --send=no --network testnet -- get_route_count
if ($LASTEXITCODE -ne 0) { throw "get_route_count failed" }

stellar contract invoke --id $contractId --source-account $readSource --send=no --network testnet -- get_route --mux_id 1
if ($LASTEXITCODE -ne 0) { throw "get_route 1 failed" }

stellar contract invoke --id $contractId --source-account $readSource --send=no --network testnet -- get_route --mux_id 2
if ($LASTEXITCODE -ne 0) { throw "get_route 2 failed" }
