import { useEffect, useState } from "react";
import { supabase } from "../supabaseClient";

type ItemTable = "inventory" | "item_catalog";
type InventoryRow = { id: number; item: string | null; cost: number | string | null };
type CatalogRow = { id: number; name: string | null; cost: number | string | null };
type ItemCostRow = {
  id: number;
  table: ItemTable;
  name: string;
  cost: string;
};

function getErrorMessage(error: unknown, fallback: string) {
  if (error instanceof Error) return error.message;
  if (typeof error === "object" && error !== null && "message" in error && typeof error.message === "string") {
    return error.message;
  }
  return fallback;
}

export default function Items() {
  const [rows, setRows] = useState<ItemCostRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [deletingKey, setDeletingKey] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const [newName, setNewName] = useState("");
  const [newCost, setNewCost] = useState("");
  const [newQty, setNewQty] = useState("1");
  const [newResell, setNewResell] = useState("");

  async function loadItems() {
    setLoading(true);
    setError("");

    try {
      const [inventory, catalog] = await Promise.all([
        supabase.from("inventory").select("id,item,cost").eq("is_active", true).order("item", { ascending: true }),
        supabase.from("item_catalog").select("id,name,cost").eq("is_active", true).order("name", { ascending: true }),
      ]);

      if (inventory.error) throw inventory.error;
      if (catalog.error) throw catalog.error;

      const inventoryRows = ((inventory.data as InventoryRow[] | null) ?? []).map((row) => ({
        id: Number(row.id),
        table: "inventory" as const,
        name: String(row.item ?? "").trim(),
        cost: row.cost == null ? "" : String(row.cost),
      }));
      const catalogRows = ((catalog.data as CatalogRow[] | null) ?? []).map((row) => ({
        id: Number(row.id),
        table: "item_catalog" as const,
        name: String(row.name ?? "").trim(),
        cost: row.cost == null ? "" : String(row.cost),
      }));

      setRows(
        [...inventoryRows, ...catalogRows]
          .filter((row) => Number.isFinite(row.id) && row.name)
          .sort((a, b) => a.name.localeCompare(b.name) || a.table.localeCompare(b.table))
      );
    } catch (e: unknown) {
      setRows([]);
      setError(getErrorMessage(e, "Failed to load items."));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadItems();
  }, []);

  function updateCost(row: ItemCostRow, cost: string) {
    setRows((current) =>
      current.map((item) => item.table === row.table && item.id === row.id ? { ...item, cost } : item)
    );
  }

  async function saveCost(row: ItemCostRow) {
    const raw = row.cost.trim();
    const parsedCost = raw === "" ? 0 : Number(raw);
    if (!Number.isFinite(parsedCost) || parsedCost < 0) {
      setError("Enter a valid unit cost of 0 or more.");
      return;
    }

    const cost = Math.round(parsedCost * 100) / 100;
    const key = `${row.table}:${row.id}`;
    setSavingKey(key);
    setError("");

    try {
      const result = row.table === "inventory"
        ? await supabase.from("inventory").update({ cost }).eq("id", row.id)
        : await supabase.from("item_catalog").update({ cost }).eq("id", row.id);
      if (result.error) throw result.error;
      setRows((current) =>
        current.map((item) => item.table === row.table && item.id === row.id
          ? { ...item, cost: String(cost) }
          : item)
      );
    } catch (e: unknown) {
      setError(getErrorMessage(e, `Failed to save ${row.name}.`));
    } finally {
      setSavingKey(null);
    }
  }

  async function addItem() {
    const name = newName.trim();
    const cost = newCost.trim() === "" ? 0 : Number(newCost);
    const qty = newQty.trim() === "" ? 0 : Number(newQty);
    const resell = newResell.trim() === "" ? 0 : Number(newResell);

    if (!name) {
      setError("Enter an item name.");
      return;
    }
    if (![cost, qty, resell].every(Number.isFinite) || cost < 0 || qty < 0 || resell < 0) {
      setError("Enter valid non-negative cost, quantity, and resale values.");
      return;
    }

    setError("");
    setSavingKey("new");
    try {
      const result = await supabase
        .from("inventory")
        .insert({
          item: name,
          cost: Math.round(cost * 100) / 100,
          qty: Math.trunc(qty),
          resell: Math.round(resell * 100) / 100,
        })
        .select("id,item,cost")
        .single();
      if (result.error) throw result.error;
      const created = result.data as InventoryRow;
      setRows((current) =>
        [...current, {
          id: Number(created.id),
          table: "inventory" as const,
          name: String(created.item ?? "").trim(),
          cost: created.cost == null ? "" : String(created.cost),
        }].sort((a, b) => a.name.localeCompare(b.name) || a.table.localeCompare(b.table))
      );
      setNewName("");
      setNewCost("");
      setNewQty("1");
      setNewResell("");
      setShowAdd(false);
    } catch (e: unknown) {
      setError(getErrorMessage(e, "Failed to add item."));
    } finally {
      setSavingKey(null);
    }
  }

  async function deleteItem(row: ItemCostRow) {
    const owner = row.table === "inventory" ? "Devan inventory" : "Chad catalog";
    if (!window.confirm(`Delete "${row.name}" (${owner}, item #${row.id}) from active items? Past sales will keep their item history.`)) return;

    const key = `${row.table}:${row.id}`;
    setDeletingKey(key);
    setError("");
    try {
      const result = row.table === "inventory"
        ? await supabase.from("inventory").update({ is_active: false }).eq("id", row.id).eq("is_active", true).select("id")
        : await supabase.from("item_catalog").update({ is_active: false }).eq("id", row.id).eq("is_active", true).select("id");
      if (result.error) throw result.error;
      if (!result.data?.length) throw new Error("Item was not removed. Refresh the list and try again.");
      setRows((current) => current.filter((item) => item.table !== row.table || item.id !== row.id));
    } catch (e: unknown) {
      setError(getErrorMessage(e, `Failed to delete ${row.name}.`));
    } finally {
      setDeletingKey(null);
    }
  }

  return (
    <div className="page itemsPage">
      <style>{`
        .itemsPage { --items-accent: 95, 220, 202; }
        .itemsHero {
          display: flex; align-items: flex-end; justify-content: space-between; gap: 16px;
          margin: 2px 0 18px; padding: 22px 24px; border: 1px solid rgba(var(--items-accent), .22);
          border-radius: 22px; background:
            radial-gradient(ellipse at 85% 0%, rgba(var(--items-accent), .15), transparent 48%),
            linear-gradient(135deg, rgba(10, 25, 30, .92), rgba(9, 12, 21, .94));
          box-shadow: 0 18px 48px rgba(0,0,0,.24), inset 0 1px rgba(255,255,255,.04);
        }
        .itemsEyebrow { color: rgba(var(--items-accent), .9); font-size: 11px; font-weight: 850; letter-spacing: .16em; text-transform: uppercase; }
        .itemsHero h1 { margin: 5px 0 3px; font-size: clamp(1.7rem, 5vw, 2.45rem); letter-spacing: -.04em; }
        .itemsHero p { margin: 0; color: rgba(235,245,248,.68); font-size: .92rem; }
        .itemsPanel {
          padding: 16px 18px; border: 1px solid rgba(var(--items-accent), .16); border-radius: 18px;
          background: linear-gradient(145deg, rgba(13, 23, 28, .82), rgba(10, 12, 20, .92));
          box-shadow: 0 14px 36px rgba(0,0,0,.2);
        }
        .itemsList { display: grid; gap: 8px; }
        .itemsRow {
          display: grid; grid-template-columns: minmax(0, 1fr) minmax(110px, 180px) auto auto;
          align-items: center; gap: 12px; padding: 11px 12px; border: 1px solid rgba(255,255,255,.055);
          border-radius: 13px; background: rgba(255,255,255,.018);
        }
        .itemsRow:hover { border-color: rgba(var(--items-accent), .22); background: rgba(var(--items-accent), .035); }
        .itemsRowName { min-width: 0; overflow-wrap: anywhere; }
        .itemsRowName strong { display: block; font-size: .98rem; }
        .itemsRowOwner { display: block; margin-top: 3px; color: rgba(225,235,240,.55); font-size: .76rem; }
        .itemsCostLabel { display: block; margin-bottom: 4px; color: rgba(225,235,240,.62); font-size: .75rem; }
        .itemsActions { display: flex; gap: 8px; }
        .itemsAccentBtn { border-color: rgba(var(--items-accent), .4); background: rgba(var(--items-accent), .09); }
        .itemsDeleteBtn { border-color: rgba(255,120,130,.26); color: #ffc0c5; }
        .itemsAddForm { display: grid; grid-template-columns: minmax(150px, 1.5fr) repeat(3, minmax(90px, .7fr)) auto; align-items: end; gap: 10px; margin: 14px 0 0; padding: 14px; border: 1px solid rgba(var(--items-accent), .15); border-radius: 14px; background: rgba(0,0,0,.16); }
        .itemsAddForm label { min-width: 0; }
        .itemsAddForm .input { min-width: 0; }
        .itemsHint { margin: 0 0 12px; color: rgba(225,235,240,.58); font-size: .8rem; }
        .itemsEmpty { padding: 30px 12px; text-align: center; color: rgba(225,235,240,.62); }
        @media (max-width: 680px) {
          .itemsHero { align-items: flex-start; flex-direction: column; padding: 18px; }
          .itemsActions { width: 100%; }
          .itemsActions .btn { flex: 1; }
          .itemsRow { grid-template-columns: minmax(0, 1fr) minmax(110px, .8fr); gap: 10px; }
          .itemsRow .itemsActions { grid-column: 1 / -1; }
          .itemsAddForm { grid-template-columns: repeat(2, minmax(0, 1fr)); }
          .itemsAddForm label:first-child { grid-column: 1 / -1; }
          .itemsAddForm > button { grid-column: 1 / -1; }
        }
        @media (max-width: 380px) {
          .itemsRow { grid-template-columns: minmax(0, 1fr); }
          .itemsRow .itemsActions { grid-column: auto; }
        }
      `}</style>

      <div className="itemsHero">
        <div>
          <div className="itemsEyebrow">Your catalog</div>
          <h1>Items</h1>
          <p>Manage sale items and the unit costs used to calculate profit.</p>
        </div>
        <div className="itemsActions">
          <button className="btn itemsAccentBtn" type="button" onClick={() => setShowAdd((value) => !value)}>
            {showAdd ? "Close" : "+ Add item"}
          </button>
          <button className="btn" type="button" onClick={() => void loadItems()} disabled={loading}>
            {loading ? "Loading…" : "Refresh"}
          </button>
        </div>
      </div>

      {showAdd ? (
        <form className="itemsPanel itemsAddForm" onSubmit={(event) => { event.preventDefault(); void addItem(); }}>
          <label>
            <span className="itemsCostLabel">Item name</span>
            <input className="input" value={newName} onChange={(event) => setNewName(event.target.value)} placeholder="e.g. Vintage jacket" />
          </label>
          <label>
            <span className="itemsCostLabel">Unit cost</span>
            <input className="input" type="number" min={0} step="0.01" inputMode="decimal" value={newCost} onChange={(event) => setNewCost(event.target.value)} />
          </label>
          <label>
            <span className="itemsCostLabel">Quantity</span>
            <input className="input" type="number" min={0} step="1" inputMode="numeric" value={newQty} onChange={(event) => setNewQty(event.target.value)} />
          </label>
          <label>
            <span className="itemsCostLabel">Resale price</span>
            <input className="input" type="number" min={0} step="0.01" inputMode="decimal" value={newResell} onChange={(event) => setNewResell(event.target.value)} />
          </label>
          <button className="btn itemsAccentBtn" type="submit" disabled={savingKey === "new"}>
            {savingKey === "new" ? "Adding…" : "Add item"}
          </button>
        </form>
      ) : null}

      {error ? <div className="itemsPanel" role="alert" style={{ margin: "12px 0", color: "#ffc0c5" }}>{error}</div> : null}

      <section className="itemsPanel">
        <p className="itemsHint">Delete removes an item from active lists while preserving past sale records.</p>
        {rows.length === 0 && !loading ? (
          <div className="itemsEmpty">No active items yet. Add one to get started.</div>
        ) : (
          <div className="itemsList">
            {rows.map((row) => {
              const key = `${row.table}:${row.id}`;
              const owner = row.table === "inventory" ? "Devan inventory" : "Chad catalog";
              return (
                <div key={key} className="itemsRow">
                  <div className="itemsRowName">
                    <strong>{row.name}</strong>
                    <span className="itemsRowOwner">
                      {owner === "Devan inventory" ? "Devan" : "Chad"} · Item #{row.id}
                    </span>
                  </div>
                  <label>
                    <span className="itemsCostLabel">Unit cost</span>
                    <input
                      className="input"
                      type="number"
                      min={0}
                      step="0.01"
                      inputMode="decimal"
                      aria-label={`${row.name} unit cost`}
                      value={row.cost}
                      onChange={(event) => updateCost(row, event.target.value)}
                    />
                  </label>
                  <div className="itemsActions">
                    <button className="btn itemsAccentBtn" type="button" onClick={() => void saveCost(row)} disabled={savingKey === key}>
                      {savingKey === key ? "Saving…" : "Save"}
                    </button>
                    <button
                      className="btn itemsDeleteBtn"
                      type="button"
                      aria-label={`Delete ${row.name}, ${owner}, item ${row.id}`}
                      onClick={() => void deleteItem(row)}
                      disabled={deletingKey === key}
                    >
                      {deletingKey === key ? "Deleting…" : "Delete"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
