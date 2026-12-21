// src/components/Layout.tsx
import { useEffect, useState } from "react";
import { Outlet, NavLink, useLocation } from "react-router-dom";
import { formatMoney } from "../lib/money";
import { getDreamsBalance } from "../lib/store";

const links: { to: string; label: string; end?: boolean }[] = [
  { to: "/", label: "Dashboard", end: true },
  { to: "/items", label: "Items" },
  { to: "/sales", label: "Input Sale" },
  { to: "/dreams", label: "DREAMS" },
  { to: "/sales-metrics", label: "Sales Metrics" },
  { to: "/item-sales", label: "Item % sales" },
  { to: "/tracking", label: "Tracking" },
  { to: "/new-product", label: "Product Cost" },
];

export default function Layout() {
  const isDashboard = useLocation().pathname === "/";
  const [dreamsTotal, setDreamsTotal] = useState(() => getDreamsBalance());

  useEffect(() => {
    const refresh = () => setDreamsTotal(getDreamsBalance());
    window.addEventListener("ad_store_updated", refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener("ad_store_updated", refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);

  return (
    <div className={`layout${isDashboard ? " dashboardLayout" : ""}`}>
      {/* Inline CSS so it NEVER “disappears” due to other css changes */}
      <style>{`
        .layout {
          min-height: 100vh;
        }

        /* NAV WRAPPER (NOT sticky, NOT fixed) */
        .topNavWrap {
          padding: 14px 14px 10px;
        }

        .brandRow{
          display:flex;
          align-items:center;
          justify-content:space-between;
          gap: 10px;
          margin-bottom: 10px;
          color: rgba(255,255,255,0.92);
          flex-wrap:wrap;
        }
        .brandTitle{
          font-weight: 950;
          letter-spacing: .2px;
          display:flex;
          align-items:center;
          gap: 8px;
        }
        .brandSub{
          font-size: 12px;
          font-weight: 850;
          color: rgba(255,255,255,0.60);
          margin-top: 2px;
        }
        .dreamsIndicator{
          padding: 6px 10px;
          border: 1px solid rgba(245, 220, 150, .42);
          border-radius: 9px;
          background: rgba(32, 27, 13, .32);
          color: rgba(255, 239, 184, .96);
          font-size: 12px;
          font-weight: 800;
          letter-spacing: .04em;
          white-space: nowrap;
        }

        /* Nebula/pills tab bar */
        .topNav {
          display: flex;
          flex-wrap: wrap;          /* ✅ wraps into 2 rows if needed */
          gap: 10px;
          align-items: center;
          padding: 10px;
          border-radius: 18px;
          border: 1px solid rgba(255,143,42,0.20);
          background: linear-gradient(180deg, rgba(0,0,0,0.42), rgba(16,10,6,0.44));
          backdrop-filter: blur(10px);
          -webkit-backdrop-filter: blur(10px);
          box-shadow: 0 18px 60px rgba(0,0,0,0.45), 0 0 28px rgba(255,143,42,0.12);
        }

        .topNav a {
          display: inline-flex;     /* ✅ prevents “text run-on” */
          align-items: center;
          justify-content: center;
          height: 38px;
          padding: 0 14px;
          border-radius: 999px;
          text-decoration: none;
          white-space: nowrap;
          font-weight: 950;
          font-size: 13px;
          letter-spacing: .2px;

          color: rgba(255,255,255,0.90);
          border: 1px solid rgba(255,143,42,0.22);
          background: rgba(255,255,255,0.02);
        }

        .topNav a:hover{
          border-color: rgba(255,168,84,0.55);
          background: rgba(255,143,42,0.14);
        }

        .topNav a.active {
          border-color: rgba(255,168,84,0.72);
          background: linear-gradient(180deg, rgba(255,143,42,0.30), rgba(255,255,255,0.03));
          box-shadow: 0 18px 50px rgba(0,0,0,0.35), 0 0 18px rgba(255,143,42,0.30);
        }

        /* Page container spacing */
        .pageWrap{
          padding: 0 14px 24px;
        }

        /* Mobile spacing / slightly tighter pills */
        @media (max-width: 520px){
          .topNavWrap{ padding: 12px 12px 8px; }
          .topNav{ gap: 8px; padding: 8px; }
          .topNav a{ height: 36px; padding: 0 12px; font-size: 12.5px; }
          .pageWrap{ padding: 0 12px 22px; }
        }
      `}</style>

      <div className="topNavWrap">
        <div className="brandRow">
          <div>
            <div className="brandTitle">☁️ Dream Room ☁️</div>
            <div className="brandSub">Dreamers only ✨</div>
          </div>
          <div className="dreamsIndicator" aria-live="polite" aria-label={`Cash in box ${formatMoney(dreamsTotal)}`}>
            Box $ · {formatMoney(dreamsTotal)}
          </div>
        </div>

        <nav className="topNav" aria-label="Primary">
          {links.map((l) => (
            <NavLink
              key={l.to}
              to={l.to}
              end={l.end}
              className={({ isActive }) => (isActive ? "active" : "")}
            >
              {l.label}
            </NavLink>
          ))}
        </nav>
      </div>

      <main className="pageWrap">
        <Outlet />
      </main>
    </div>
  );
}
