import { useEffect, useRef, useState } from "react";
import { Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { api, clearToken, token } from "./api";
import { BrandMark } from "./ui/core";
import { PreferencesProvider, ToastProvider, useToast } from "./ui/overlays";
import { Shell } from "./shell/Shell";
import Login from "./pages/Login";
import { Home } from "./pages/Home";
import { MapPage } from "./pages/MapPage";
import { Scenarios } from "./pages/Scenarios";
import { Stories } from "./pages/Stories";
import { Growth } from "./pages/Growth";
import { History } from "./pages/History";
import { RehearsalPage } from "./pages/Rehearsal";
import { PracticeRoom } from "./pages/Practice";
import { Review } from "./pages/Review";
import { SimulationLobby, SimulationRoom } from "./pages/Simulation";
import { ImmersiveLobby, ImmersiveRoomPage } from "./pages/Immersive";
import { Settings } from "./pages/Settings";
import { AccountActionPage, AccountPage } from "./pages/Account";
import { CalibrationPage } from "./pages/Calibration";

type User = { id: string; email: string; displayName: string; roles: string[] };

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!token()) {
      setReady(true);
      return;
    }
    api<User>("/me")
      .then(setUser)
      .catch(() => clearToken())
      .finally(() => setReady(true));
  }, []);

  useEffect(() => {
    const onProfileChanged = (event: Event) => {
      const displayName = (event as CustomEvent<{ displayName?: string }>).detail?.displayName;
      if (displayName) {
        setUser((prev) => (prev ? { ...prev, displayName } : prev));
      }
    };
    window.addEventListener("account-profile-changed", onProfileChanged);
    return () => window.removeEventListener("account-profile-changed", onProfileChanged);
  }, []);

  return (
    <PreferencesProvider>
      <ToastProvider>
        <ScrollToTop />
        <AuthExpiredHandler ready={ready} setUser={setUser} />
        {!ready ? (
          <Splash />
        ) : (
          <Routes>
            <Route path="/login" element={<Login setUser={setUser} />} />
            <Route path="/account-action" element={<AccountActionPage />} />
            <Route
              path="/"
              element={
                user ? (
                  <ShellRoute user={user} setUser={setUser} />
                ) : (
                  <Navigate to="/login" replace />
                )
              }
            >
              <Route index element={<Home name={user?.displayName || "你"} />} />
              <Route path="map" element={<MapPage />} />
              <Route path="scenarios" element={<Scenarios />} />
              <Route path="practice/:id" element={<PracticeRoom />} />
              <Route path="review/:id" element={<Review />} />
              <Route path="stories" element={<Stories />} />
              <Route path="growth" element={<Growth />} />
              <Route path="history" element={<History />} />
              <Route path="rehearsal" element={<RehearsalPage />} />
              <Route path="settings" element={<Settings />} />
              <Route path="immersive" element={<ImmersiveLobby />} />
              <Route path="immersive/:id" element={<ImmersiveRoomPage />} />
              <Route path="simulation" element={<SimulationLobby />} />
              <Route path="simulation/:id" element={<SimulationRoom />} />
              <Route path="account" element={<AccountPage />} />
              <Route path="calibration" element={<CalibrationPage />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        )}
      </ToastProvider>
    </PreferencesProvider>
  );
}

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "instant" as ScrollBehavior });
  }, [pathname]);
  return null;
}

function AuthExpiredHandler({
  ready,
  setUser,
}: {
  ready: boolean;
  setUser: (user: User | null) => void;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const lastAlertRef = useRef(0);
  const pathRef = useRef(location.pathname);
  const readyRef = useRef(ready);

  pathRef.current = location.pathname;
  readyRef.current = ready;

  useEffect(() => {
    const onExpired = () => {
      clearToken();
      setUser(null);
      const onAuthPage =
        pathRef.current.startsWith("/login") || pathRef.current.startsWith("/account-action");
      if (!onAuthPage) {
        if (readyRef.current) {
          const now = Date.now();
          if (now - lastAlertRef.current > 2000) {
            lastAlertRef.current = now;
            toast.push("登录状态已过期，请重新登录后继续练习", "info");
          }
        }
        navigate("/login", { replace: true });
      }
    };
    window.addEventListener("auth:expired", onExpired);
    return () => window.removeEventListener("auth:expired", onExpired);
  }, [navigate, setUser, toast]);

  return null;
}

function ShellRoute({ user, setUser }: { user: User; setUser: (user: User | null) => void }) {
  const navigate = useNavigate();
  return (
    <Shell
      user={user}
      logout={async () => {
        await api("/auth/logout", { method: "POST" }).catch(() => undefined);
        clearToken();
        setUser(null);
        navigate("/login");
      }}
    />
  );
}

function Splash() {
  return (
    <div className="os-splash">
      <motion.div
        className="os-splash__emblem"
        initial={{ scale: 0.86, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.45, ease: [0.2, 0.75, 0.2, 1] }}
      >
        <BrandMark size={68} />
      </motion.div>
      <motion.span
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.15, duration: 0.35 }}
      >
        正在进入澄镜教练空间…
      </motion.span>
    </div>
  );
}
