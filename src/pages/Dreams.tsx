import { useEffect, useState } from "react";
import { formatMoney } from "../lib/money";
import { getDreamsBalance, setDreamsBalance } from "../lib/store";
import { supabase } from "../supabaseClient";

function localDateISO() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export default function Dreams() {
  const [balance, setBalance] = useState(() => getDreamsBalance());
  const [balanceInput, setBalanceInput] = useState(() => String(getDreamsBalance()));
  const [amount, setAmount] = useState("");
  const [error, setError] = useState("");
  const [returnDate, setReturnDate] = useState(localDateISO);
  const [returnAmount, setReturnAmount] = useState("");
  const [returnError, setReturnError] = useState("");
  const [returnSaved, setReturnSaved] = useState("");
  const [savingReturn, setSavingReturn] = useState(false);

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

  async function saveReturn() {
    const parsedAmount = Number(returnAmount);
    if (!returnDate || !Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setReturnError("Enter a return date and an amount greater than $0.");
      setReturnSaved("");
      return;
    }

    setSavingReturn(true);
    setReturnError("");
    setReturnSaved("");
    try {
      const { error: insertError } = await supabase
        .from("profit_adjustments")
        .insert({
          adjustment_date: returnDate,
          amount: Math.round(parsedAmount * 100) / 100,
        });
      if (insertError) throw insertError;

      setReturnAmount("");
      setReturnSaved(`Return saved. ${formatMoney(parsedAmount)} will be deducted from ${new Date(`${returnDate}T00:00:00`).toLocaleDateString(undefined, { month: "long", year: "numeric" })} profit.`);
    } catch (e: unknown) {
      setReturnError(e instanceof Error ? e.message : "Could not save return.");
    } finally {
      setSavingReturn(false);
    }
  }

  return (
    <div className="page dreamsPage">
      <style>{`
        .dreamsPage { --dream-accent: 238, 210, 135; }
        .dreamsHero {
          position: relative; overflow: hidden; margin: 2px 0 16px; padding: 24px;
          border: 1px solid rgba(var(--dream-accent), .28); border-radius: 22px;
          background:
            radial-gradient(ellipse at 82% 0%, rgba(var(--dream-accent), .16), transparent 43%),
            linear-gradient(135deg, rgba(28, 27, 21, .94), rgba(11, 16, 18, .96));
          box-shadow: 0 18px 48px rgba(0,0,0,.24), inset 0 1px rgba(255,255,255,.05);
        }
        .dreamsHero::after {
          content: ""; position: absolute; width: 190px; height: 190px; right: 4%; top: -80px;
          border: 1px solid rgba(var(--dream-accent), .12); border-radius: 50%;
          box-shadow: 0 0 0 18px rgba(var(--dream-accent), .025), 0 0 0 38px rgba(var(--dream-accent), .02);
          pointer-events: none;
        }
        .dreamsEyebrow { color: rgba(var(--dream-accent), .86); font-size: 11px; font-weight: 850; letter-spacing: .16em; text-transform: uppercase; }
        .dreamsHero h1 { margin: 6px 0 2px; font-size: clamp(1.8rem, 6vw, 2.7rem); letter-spacing: .1em; }
        .dreamsHero p { margin: 0; color: rgba(245,242,224,.66); font-size: .92rem; }
        .dreamsVault {
          max-width: 720px; padding: clamp(18px, 4vw, 28px) !important;
          border: 1px solid rgba(var(--dream-accent), .22) !important; border-radius: 20px !important;
          background: linear-gradient(145deg, rgba(28, 27, 21, .9), rgba(10, 15, 17, .94)) !important;
          box-shadow: 0 20px 50px rgba(0,0,0,.28), inset 0 1px rgba(255,255,255,.045) !important;
        }
        .dreamsBalanceLabel { color: rgba(var(--dream-accent), .74); font-size: .78rem; font-weight: 800; letter-spacing: .12em; text-transform: uppercase; }
        .dreamsBalance { margin-top: 5px; color: #f1d991; font-size: clamp(2rem, 8vw, 3rem); font-weight: 900; line-height: 1.1; font-variant-numeric: tabular-nums; text-shadow: 0 0 28px rgba(var(--dream-accent), .14); }
        .dreamsForm { margin-top: 20px !important; }
        .dreamsForm .label { color: rgba(245,242,224,.68); font-weight: 700; }
        .dreamsForm .input { min-width: 0; border-color: rgba(var(--dream-accent), .2); background: rgba(4,8,10,.64); }
        .dreamsForm .input:focus { border-color: rgba(var(--dream-accent), .52); box-shadow: 0 0 0 3px rgba(var(--dream-accent), .1); }
        .dreamsForm .btn { border-color: rgba(var(--dream-accent), .28); background: rgba(var(--dream-accent), .075); }
        .dreamsForm .btn:hover { border-color: rgba(var(--dream-accent), .55); background: rgba(var(--dream-accent), .14); }
        .dreamsReturns { margin-top: 14px; }
        .dreamsReturns h2 { margin: 0; }
        .dreamsReturnDescription { margin: 6px 0 0; color: rgba(245,242,224,.68); font-size: .9rem; }
        .dreamsReturnMessage { color: rgba(245,242,224,.9); font-size: .88rem; overflow-wrap: anywhere; }
        @media (max-width: 520px) {
          .dreamsHero { padding: 18px; }
          .dreamsForm .dreamsActionRow { display: grid !important; grid-template-columns: 1fr; }
          .dreamsForm .dreamsActionRow .btn { width: 100%; }
        }
      `}</style>
      <header className="dreamsHero">
        <div className="dreamsEyebrow">The shared savings vault</div>
        <h1>DREAMS</h1>
        <p>Keep the big plans in view, one contribution at a time.</p>
      </header>
      {error ? <div className="card" role="alert" style={{ padding: 12, marginBottom: 12 }}>{error}</div> : null}

      <section className="card dreamsVault">
        <div className="dreamsBalanceLabel">Current total</div>
        <div className="dreamsBalance" aria-live="polite">{formatMoney(balance)}</div>

        <div className="dreamsForm" style={{ display: "grid", gap: 10 }}>
          <label className="label" htmlFor="dreams-balance">Set total</label>
          <div className="dreamsActionRow" style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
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
          <div className="dreamsActionRow" style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button className="btn" type="button" onClick={() => applyAmount(1)}>Add amount</button>
            <button className="btn" type="button" onClick={() => applyAmount(-1)}>Subtract amount</button>
          </div>
        </div>
      </section>

      <section className="card dreamsVault dreamsReturns" aria-labelledby="returns-title">
        <h2 id="returns-title">Return</h2>
        <p className="dreamsReturnDescription">Deduct a return from profit for its month. Revenue stays unchanged.</p>
        <div className="dreamsForm" style={{ display: "grid", gap: 10 }}>
          <label className="label" htmlFor="return-date">Return date</label>
          <input
            id="return-date"
            className="input"
            type="date"
            value={returnDate}
            onChange={(event) => setReturnDate(event.target.value)}
          />

          <label className="label" htmlFor="return-amount">Profit to deduct</label>
          <input
            id="return-amount"
            className="input"
            type="number"
            min="0.01"
            step="0.01"
            inputMode="decimal"
            value={returnAmount}
            onChange={(event) => setReturnAmount(event.target.value)}
          />
          <button className="btn" type="button" onClick={saveReturn} disabled={savingReturn}>
            {savingReturn ? "Saving…" : "Return"}
          </button>
          {returnError ? <div className="dreamsReturnMessage" role="alert">{returnError}</div> : null}
          {returnSaved ? <div className="dreamsReturnMessage" role="status">{returnSaved}</div> : null}
        </div>
      </section>
    </div>
  );
}
