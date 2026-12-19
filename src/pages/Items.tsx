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

export default function Items() {
  const [rows, setRows] = useState<ItemCostRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function loadItems() {
    setLoading(true);
    setError("");

    try {
      const [inventory, catalog] = await Promise.all([
        supabase.from("inventory").select("id,item,cost").order("item", { ascending: true }),
        supabase.from("item_catalog").select("id,name,cost").order("name", { ascending: true }),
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
      setError(e instanceof Error ? e.message : "Failed to load items.");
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
      setError(e instanceof Error ? e.message : `Failed to save ${row.name}.`);
    } finally {
      setSavingKey(null);
    }
  }

  return (
    <div className="page">
      <div className="row" style={{ justifyContent: "space-between", alignItems: "center", gap: 12 }}>
        <h1 style={{ margin: 0 }}>Items</h1>
        <button className="btn" type="button" onClick={() => void loadItems()} disabled={loading}>
          {loading ? "Loading…" : "Refresh"}
        </button>
      </div>

      <p className="muted">Set the unit cost used when calculating sale profit.</p>
      {error ? <div className="card" role="alert" style={{ padding: 12, marginBottom: 12 }}>{error}</div> : null}

      <div className="card" style={{ padding: 16 }}>
        {rows.length === 0 && !loading ? (
          <div className="muted">No items found.</div>
        ) : (
          <div style={{ display: "grid", gap: 10 }}>
            {rows.map((row) => {
              const key = `${row.table}:${row.id}`;
              return (
                <div
                  key={key}
                  style={{
                    display: "grid",
                    gridTemplateColumns: "minmax(0, 1fr) minmax(110px, 180px) auto",
                    alignItems: "center",
                    gap: 10,
                    padding: "8px 0",
                    borderBottom: "1px solid rgba(255,255,255,0.08)",
                  }}
                >
                  <div>
                    <strong>{row.name}</strong>
                    <div className="muted" style={{ fontSize: 12 }}>
                      {row.table === "inventory" ? "Devan" : "Chad"}
                    </div>
                  </div>
                  <label>
                    <span className="muted" style={{ display: "block", fontSize: 12 }}>Unit cost</span>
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
                  <button
                    className="btn"
                    type="button"
                    onClick={() => void saveCost(row)}
                    disabled={savingKey === key}
                  >
                    {savingKey === key ? "Saving…" : "Save"}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
