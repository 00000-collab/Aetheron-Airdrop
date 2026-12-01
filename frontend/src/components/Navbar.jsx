import { useEffect, useState } from "react";
import { NavLink } from "react-router-dom";
import { useToast } from "../context/ToastContext";
import "./Navbar.css";

export default function Navbar() {
  const [installPrompt, setInstallPrompt] = useState(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const toast = useToast();

  useEffect(() => {
    if (window.matchMedia?.("(display-mode: standalone)")?.matches) {
      setIsInstalled(true);
    }
    const onBeforeInstall = (e) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    const onInstalled = () => {
      setInstallPrompt(null);
      setIsInstalled(true);
      toast.success("SHT DApp installed!");
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, [toast]);

  const handleInstallClick = async () => {
    if (installPrompt) {
      installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice?.outcome === "accepted") {
        setInstallPrompt(null);
      }
      return;
    }
    toast.info("Use Chrome Menu (⋮) → Install AETHERON AIRDROP to install on desktop or Android.");
  };

  return (
    <nav className="sht-nav">
      <div className="sht-nav-inner">
        <NavLink to="/" end>Dashboard</NavLink>
        <NavLink to="/transfer">Transfer</NavLink>
        <NavLink to="/approve">Approve</NavLink>
        <NavLink to="/transfer-from">Transfer From</NavLink>
        <NavLink to="/burn">Burn</NavLink>
        <NavLink to="/owner">Owner Panel</NavLink>
        <NavLink to="/tap">Tap to Earn</NavLink>
        {!isInstalled && (
          <button
            type="button"
            onClick={handleInstallClick}
            style={{
              marginLeft: "auto",
              padding: "0.35rem 0.75rem",
              borderRadius: "999px",
              border: "1px solid rgba(250, 204, 21, 0.45)",
              background: "rgba(250, 204, 21, 0.12)",
              color: "#facc15",
              fontSize: "0.82rem",
              fontWeight: 600,
              display: "inline-flex",
              alignItems: "center",
              gap: "0.4rem",
              cursor: "pointer",
              whiteSpace: "nowrap",
            }}
          >
            <img
              src="/aetheron-tap-logo.jpg"
              alt=""
              width="18"
              height="18"
              style={{ borderRadius: "50%", objectFit: "cover" }}
            />
            Install App
          </button>
        )}
      </div>
    </nav>
  );
}
