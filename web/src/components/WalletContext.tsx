"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import { Keypair, StrKey, TransactionBuilder } from "@stellar/stellar-sdk";
import {
  getNetworkDetails,
  isConnected,
  requestAccess,
  signTransaction as freighterSign,
} from "@stellar/freighter-api";
import { IS_TESTNET, NETWORK_PASSPHRASE, STELLAR_NETWORK } from "@/lib/stellar";

export type WalletMode = "none" | "freighter" | "demo";

interface WalletContextValue {
  address: string | null;
  mode: WalletMode;
  connecting: boolean;
  connectingLabel: string | null;
  error: string | null;
  modalOpen: boolean;
  openWalletModal: () => void;
  closeWalletModal: () => void;
  clearError: () => void;
  connectFreighter: () => Promise<void>;
  connectDemoWallet: () => Promise<void>;
  disconnect: () => void;
  signXdr: (xdr: string) => Promise<string>;
  testnetMode: boolean;
  toggleTestnetMode: () => void;
}

const WalletContext = createContext<WalletContextValue | null>(null);
const DEMO_SECRET_KEY = "muxroute_demo_testnet_secret";
const TESTNET_MODE_KEY = "muxroute_testnet_mode";

function formatFreighterError(err: unknown, fallback: string): string {
  if (typeof err === "string" && err.trim()) return err;
  if (err && typeof err === "object") {
    const obj = err as { message?: unknown; code?: unknown };
    if (typeof obj.message === "string" && obj.message.trim()) {
      return obj.message;
    }
    try {
      return JSON.stringify(err);
    } catch {
      return fallback;
    }
  }
  return fallback;
}

export function WalletProvider({ children }: { children: React.ReactNode }) {
  const [address, setAddress] = useState<string | null>(null);
  const [mode, setMode] = useState<WalletMode>("none");
  const [connecting, setConnecting] = useState(false);
  const [connectingLabel, setConnectingLabel] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [testnetMode, setTestnetMode] = useState(false);

  useEffect(() => {
    try {
      if (sessionStorage.getItem(TESTNET_MODE_KEY) === "1") {
        setTestnetMode(true);
      }
    } catch {
      // ignore storage errors
    }
    if (!IS_TESTNET) return;
    try {
      const saved = sessionStorage.getItem(DEMO_SECRET_KEY);
      if (saved) {
        const kp = Keypair.fromSecret(saved);
        setAddress(kp.publicKey());
        setMode("demo");
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const toggleTestnetMode = () => {
    setTestnetMode((prev) => {
      const next = !prev;
      try {
        sessionStorage.setItem(TESTNET_MODE_KEY, next ? "1" : "0");
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const openWalletModal = () => {
    setError(null);
    setModalOpen(true);
  };

  const closeWalletModal = () => {
    if (!connecting) setModalOpen(false);
  };

  const clearError = () => setError(null);

  const connectFreighter = async () => {
    setConnecting(true);
    setConnectingLabel("Checking Freighter / Varial extension...");
    setError(null);
    try {
      const conn = await isConnected();
      if (!conn.isConnected) {
        throw new Error(
          "Freighter / Varial extension not detected. Try the 1-Click Testnet Demo Wallet below."
        );
      }
      const access = await requestAccess();
      if (access.error) {
        throw new Error(
          formatFreighterError(access.error, "Wallet access denied")
        );
      }
      if (!access.address || !StrKey.isValidEd25519PublicKey(access.address)) {
        throw new Error("Wallet did not return a valid Stellar public key");
      }
      const net = await getNetworkDetails();
      if (net.error) {
        throw new Error(
          formatFreighterError(net.error, "Could not verify wallet network")
        );
      }
      if (net.networkPassphrase && net.networkPassphrase !== NETWORK_PASSPHRASE) {
        throw new Error(
          `Switch your wallet to Stellar ${STELLAR_NETWORK} before connecting.`
        );
      }
      setAddress(access.address);
      setMode("freighter");
      sessionStorage.removeItem(DEMO_SECRET_KEY);
      setModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to connect wallet");
    } finally {
      setConnecting(false);
      setConnectingLabel(null);
    }
  };

  const connectDemoWallet = async () => {
    if (!IS_TESTNET) {
      setError("Demo wallet is disabled outside Stellar Testnet.");
      return;
    }
    setConnecting(true);
    setConnectingLabel("Funding Testnet Demo Wallet via Friendbot...");
    setError(null);
    try {
      let secret = sessionStorage.getItem(DEMO_SECRET_KEY);
      let kp: Keypair;
      if (secret) {
        kp = Keypair.fromSecret(secret);
      } else {
        kp = Keypair.random();
        secret = kp.secret();
        const res = await fetch(
          `https://friendbot.stellar.org/?addr=${encodeURIComponent(kp.publicKey())}`
        );
        if (!res.ok) {
          throw new Error("Friendbot funding failed. Please retry.");
        }
        sessionStorage.setItem(DEMO_SECRET_KEY, secret);
      }
      setAddress(kp.publicKey());
      setMode("demo");
      setModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Demo wallet setup failed");
    } finally {
      setConnecting(false);
      setConnectingLabel(null);
    }
  };

  const disconnect = () => {
    setAddress(null);
    setMode("none");
    setError(null);
    sessionStorage.removeItem(DEMO_SECRET_KEY);
  };

  const signXdr = async (xdr: string): Promise<string> => {
    if (typeof window !== "undefined") {
      let inFrame = true;
      try {
        inFrame = window.self !== window.top;
      } catch {
        inFrame = true;
      }
      if (inFrame) {
        throw new Error(
          "Transaction signing is blocked inside embedded frames. Open checkout in a top-level tab."
        );
      }
    }
    if (mode === "demo") {
      if (!IS_TESTNET) {
        throw new Error("Demo wallet signing is disabled outside Testnet");
      }
      const secret = sessionStorage.getItem(DEMO_SECRET_KEY);
      if (!secret) throw new Error("Demo wallet session expired");
      const kp = Keypair.fromSecret(secret);
      const tx = TransactionBuilder.fromXDR(xdr, NETWORK_PASSPHRASE);
      tx.sign(kp);
      return tx.toXDR();
    }
    if (mode === "freighter") {
      const unsignedTx = TransactionBuilder.fromXDR(xdr, NETWORK_PASSPHRASE);
      const expectedHash = Buffer.from(unsignedTx.hash()).toString("hex");
      const res = await freighterSign(xdr, {
        networkPassphrase: NETWORK_PASSPHRASE,
        address: address ?? undefined,
      });
      if (res.error) {
        throw new Error(
          formatFreighterError(res.error, "Transaction signing rejected")
        );
      }
      if (!res.signedTxXdr) {
        throw new Error("Wallet returned an empty signed transaction");
      }
      if (res.signerAddress && address && res.signerAddress !== address) {
        throw new Error("Wallet signed with a different account than connected");
      }
      const signedTx = TransactionBuilder.fromXDR(
        res.signedTxXdr,
        NETWORK_PASSPHRASE
      );
      if (Buffer.from(signedTx.hash()).toString("hex") !== expectedHash) {
        throw new Error("Signed transaction hash does not match unsigned request");
      }
      return res.signedTxXdr;
    }
    throw new Error("Connect a wallet first");
  };

  return (
    <WalletContext.Provider
      value={{
        address,
        mode,
        connecting,
        connectingLabel,
        error,
        modalOpen,
        openWalletModal,
        closeWalletModal,
        clearError,
        connectFreighter,
        connectDemoWallet,
        disconnect,
        signXdr,
        testnetMode,
        toggleTestnetMode,
      }}
    >
      {children}
    </WalletContext.Provider>
  );
}

export function useWallet() {
  const ctx = useContext(WalletContext);
  if (!ctx) throw new Error("useWallet must be inside WalletProvider");
  return ctx;
}
