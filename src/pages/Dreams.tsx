import { useEffect, useState } from "react";
import { formatMoney } from "../lib/money";
import { getDreamsBalance, setDreamsBalance } from "../lib/store";

export default function Dreams() {
  const [balance, setBalance] = useState(() => getDreamsBalance());
  const [balanceInput, setBalanceInput] = useState(() => String(getDreamsBalance()));
  const [amount, setAmount] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const refresh = () => {
      const next = getDreamsBalance();
      setBalance(next);
      setBalanceInput(String(next));
    };
    window.addEventListener("ad_store_updated", refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener("ad_store_updated", refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);

  function saveBalance(next: number) {
    try {
      setDreamsBalance(next);
      const saved = getDreamsBalance();
      setBalance(saved);
      setBalanceInput(String(saved));
      setError("");
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to save DREAMS.");
    }
  }

  function setCustomBalance() {
    const next = balanceInput.trim() === "" ? NaN : Number(balanceInput);
    if (!Number.isFinite(next)) {
      setError("Enter a valid DREAMS total.");
      return;
    }
    saveBalance(next);
  }

  function applyAmount(direction: 1 | -1) {
    const value = amount.trim() === "" ? NaN : Number(amount);
    if (!Number.isFinite(value) || value < 0) {
      setError("Enter an amount of 0 or more.");
      return;
    }
    saveBalance(balance + direction * value);
    setAmount("");
  }

  return (
    <div className="page">
      <h1 style={{ marginTop: 0 }}>DREAMS</h1>
      {error ? <div className="card" role="alert" style={{ padding: 12, marginBottom: 12 }}>{error}</div> : null}

      <section className="card" style={{ padding: 20, maxWidth: 620 }}>
        <div className="muted">Current total</div>
        <div className="kpiValue" aria-live="polite">{formatMoney(balance)}</div>

        <div style={{ display: "grid", gap: 10, marginTop: 20 }}>
          <label className="label" htmlFor="dreams-balance">Set total</label>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <input
              id="dreams-balance"
              className="input"
              type="number"
              step="0.01"
              inputMode="decimal"
              value={balanceInput}
              onChange={(event) => setBalanceInput(event.target.value)}
            />
            <button className="btn" type="button" onClick={setCustomBalance}>Save total</button>
          </div>

          <label className="label" htmlFor="dreams-adjustment">Amount</label>
          <input
            id="dreams-adjustment"
            className="input"
            type="number"
            min={0}
            step="0.01"
            inputMode="decimal"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button className="btn" type="button" onClick={() => applyAmount(1)}>Add amount</button>
            <button className="btn" type="button" onClick={() => applyAmount(-1)}>Subtract amount</button>
          </div>
        </div>
      </section>
    </div>
  );
}
