import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const webDir = process.cwd();
const apiDir = path.join(webDir, "src", "app", "api");
const backupDir = path.join(webDir, ".api-backup-static-export");

const hadApi = fs.existsSync(apiDir);
if (hadApi) {
  if (fs.existsSync(backupDir)) fs.rmSync(backupDir, { recursive: true, force: true });
  fs.renameSync(apiDir, backupDir);
}

try {
  const env = {
    ...process.env,
    CF_PAGES: "1",
    NEXT_PUBLIC_STATIC_EXPORT: "1",
    NEXT_PUBLIC_BASE_PATH: process.env.NEXT_PUBLIC_BASE_PATH || "",
    NEXT_PUBLIC_STELLAR_NETWORK: process.env.NEXT_PUBLIC_STELLAR_NETWORK || "TESTNET",
    NEXT_PUBLIC_STELLAR_RPC_URL:
      process.env.NEXT_PUBLIC_STELLAR_RPC_URL || "https://soroban-testnet.stellar.org",
    NEXT_PUBLIC_MUXROUTE_CONTRACT_ID:
      process.env.NEXT_PUBLIC_MUXROUTE_CONTRACT_ID ||
      "CCA634SMJFPZ2WXTK2CFH2MHK6R4BIY4MPV5WFGHXNRB7H2CE3E62IGQ",
    NEXT_PUBLIC_XLM_SAC_ID:
      process.env.NEXT_PUBLIC_XLM_SAC_ID ||
      "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC",
    NEXT_PUBLIC_USDC_SAC_ID:
      process.env.NEXT_PUBLIC_USDC_SAC_ID ||
      "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA",
  };

  const npmCmd = process.platform === "win32" ? "npm.cmd" : "npm";
  const res = spawnSync(npmCmd, ["run", "build"], {
    cwd: webDir,
    env,
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  process.exitCode = res.status ?? 1;
} finally {
  if (hadApi && fs.existsSync(backupDir)) {
    fs.renameSync(backupDir, apiDir);
  }
}
