import React, { useState, useEffect, useRef } from "react";
import { playSound, bindVideoSoundtrack } from "../utils/sounds";
import { apiFetch, IS_STANDALONE_BUILD } from "../config/api";

interface LoginScreenProps {
  backgroundUrl?: string | null;
  /**
   * Message from the parent explaining why the form is being shown, e.g. the
   * Telegram handshake succeeded but the account has not been registered yet.
   */
  notice?: string;
  onLogin: (
    name: string,
    role: "admin" | "player",
    color: string,
    token?: string,
    forceId?: string
  ) => void;
}

const CYBERPUNK_COLORS = [
  { name: "Красный Неон", hex: "#E11D48" },
  { name: "Матрица", hex: "#059669" },
  { name: "Синий Лазер", hex: "#2563EB" },
  { name: "Золотой Нанит", hex: "#D4A017" },
  { name: "Ультрафиолет", hex: "#9333EA" },
];

/**
 * Exact percentage centers of the 5 painted octagonal frames on Log.png (768x1376).
 * Calculated from the background artwork:
 * Frame centers X: 180px (23.44%), 285px (37.11%), 385px (50.13%), 485px (63.15%), 590px (76.82%).
 * Frame centers Y: 1157px (84.08%).
 */
const TOKEN_FRAME_CENTERS_X = [23.44, 37.11, 50.13, 63.15, 76.82];

export default function LoginScreen({ backgroundUrl, notice, onLogin }: LoginScreenProps) {
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [selectedColor, setSelectedColor] = useState("#D4A017");
  const [errorMsg, setErrorMsg] = useState(notice || "");
  const [loading, setLoading] = useState(false);
  const [handleLocked, setHandleLocked] = useState(false);
  const [isKeyboardShifted, setIsKeyboardShifted] = useState(false);
  const [baseHeight, setBaseHeight] = useState<number | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const blurTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // A notice arriving after mount (the Telegram handshake resolves
  // asynchronously) must still reach the user.
  useEffect(() => {
    if (notice) setErrorMsg(notice);
  }, [notice]);

  const pathOf = (u: string) => u.split("?")[0].toLowerCase();
  const customIsVideo =
    !!backgroundUrl &&
    (pathOf(backgroundUrl).endsWith(".mp4") ||
      pathOf(backgroundUrl).endsWith(".mov") ||
      backgroundUrl.startsWith("data:video"));
  const bg = customIsVideo ? backgroundUrl! : "/Log.mp4?v=14";
  const isVideo = true;

  useEffect(() => bindVideoSoundtrack(videoRef.current), [bg]);

  useEffect(() => {
    const tg = (window as any).Telegram?.WebApp;
    const fromTg = tg?.initDataUnsafe?.user?.username;
    if (fromTg) {
      setName("@" + fromTg);
      setHandleLocked(true);
    }
  }, []);

  // Lock base screen height on mount so the container aspect ratio stays completely
  // stable even when mobile keyboards resize window.innerHeight / 100dvh.
  useEffect(() => {
    if (typeof window !== "undefined") {
      setBaseHeight(window.innerHeight);
    }
  }, []);

  // Listen to visualViewport resize to catch virtual keyboard appearance/dismissal
  useEffect(() => {
    if (typeof window === "undefined" || !window.visualViewport) return;
    const vv = window.visualViewport;

    const onViewportChange = () => {
      if (baseHeight && vv.height < baseHeight * 0.78) {
        setIsKeyboardShifted(true);
      } else if (document.activeElement?.tagName !== "INPUT") {
        setIsKeyboardShifted(false);
      }
    };

    vv.addEventListener("resize", onViewportChange);
    return () => vv.removeEventListener("resize", onViewportChange);
  }, [baseHeight]);

  const handleInputFocus = () => {
    if (blurTimerRef.current) {
      clearTimeout(blurTimerRef.current);
      blurTimerRef.current = null;
    }
    setIsKeyboardShifted(true);
    if (typeof window !== "undefined") {
      window.scrollTo(0, 0);
    }
  };

  const handleInputBlur = () => {
    // Grace period so moving from login to password input does not cause jarring jump
    blurTimerRef.current = setTimeout(() => {
      const active = document.activeElement;
      if (!active || (active.tagName !== "INPUT" && active.tagName !== "TEXTAREA")) {
        setIsKeyboardShifted(false);
        if (typeof window !== "undefined") {
          window.scrollTo(0, 0);
        }
      }
    }, 120);
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setErrorMsg("");

    if (!name.trim()) {
      setErrorMsg("Укажите ваше игровое имя!");
      playSound("error");
      return;
    }

    if (!password.trim()) {
      setErrorMsg("Введите пароль!");
      playSound("error");
      return;
    }

    playSound("click");
    setLoading(true);

    try {
      const tg = (window as any).Telegram?.WebApp;
      const response = await apiFetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          password: password.trim(),
          color: selectedColor,
          telegramId: tg?.initDataUnsafe?.user?.id,
          telegramUsername: tg?.initDataUnsafe?.user?.username,
        }),
      });

      const data = await response.json();
      setLoading(false);

      if (!response.ok) {
        setErrorMsg(data.error || "Ошибка подключения");
        playSound("error");
      } else {
        playSound("success");
        onLogin(data.name, data.role, data.color, data.token, data.id);
      }
    } catch {
      setLoading(false);
      setErrorMsg("Ошибка связи с сервером");
      playSound("error");
    }
  };

  const handleRequestRegistration = async (e: React.MouseEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setErrorMsg("Укажите ваше игровое имя для запроса!");
      playSound("error");
      return;
    }
    playSound("click");
    try {
      const res = await apiFetch("/api/telegram/request-registration", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: name.trim() }),
      });
      const data = await res.json().catch(() => ({}));

      if (res.ok) {
        setErrorMsg(
          data.alreadyPending
            ? "Заявка уже отправлена, ожидайте ответа администратора."
            : "Заявка отправлена! Пароль придёт в этот чат с ботом."
        );
        playSound("success");
      } else {
        setErrorMsg(data.error || "Не удалось отправить заявку.");
        playSound("error");
      }
    } catch {
      setErrorMsg("Не удалось отправить запрос. Попробуйте позже.");
      playSound("error");
    }
  };

  return (
    <div className="fixed inset-0 w-full h-full bg-black flex items-center justify-center font-sans overflow-hidden select-none">
      {/*
        Unified Card Container:
        Replicates the exact aspect ratio of the Log background (768x1376 / ~9:16).
        Contains BOTH the background artwork/video and ALL interactive form elements.
        When the virtual keyboard appears, the WHOLE container shifts up together
        in complete sync so nothing ever detaches or misaligns.
      */}
      <div
        className="relative w-full max-w-[56.25vh] aspect-[9/16] bg-[#0B1426] shadow-2xl overflow-hidden transition-transform duration-300 ease-out"
        style={{
          height: baseHeight ? `${baseHeight}px` : "100%",
          maxHeight: "100%",
          transform: isKeyboardShifted ? "translateY(-27%)" : "translateY(0%)",
          willChange: "transform",
        }}
      >
        {/* Background Video/Image */}
        {isVideo ? (
          <video
            ref={videoRef}
            src={bg}
            autoPlay
            loop
            playsInline
            muted
            poster="/Log.png?v=14"
            className="absolute inset-0 w-full h-full object-fill z-0 pointer-events-none"
          />
        ) : (
          <img
            src={bg}
            alt="Login Background"
            className="absolute inset-0 w-full h-full object-fill z-0 pointer-events-none"
          />
        )}

        {/* Fallback note if video missing */}
        <div className="absolute inset-0 flex flex-col items-center justify-center opacity-0 -z-10 text-gray-500 text-xs pointer-events-none">
          Пожалуйста, загрузите Log.mp4 в папку public/
        </div>

        {/* Error / Notice Overlay — positioned right above the console */}
        {errorMsg && (
          <div className="absolute top-[36%] left-[10%] right-[10%] bg-red-950/95 border border-red-500/70 rounded-xl p-2.5 text-xs md:text-sm text-red-200 text-center font-mono z-50 animate-pulse shadow-[0_0_20px_rgba(255,0,85,0.6)] backdrop-blur-md">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="absolute inset-0 z-10 pointer-events-auto">
          {/*
            1. Имя / Логин Input
            Exact fit over the painted "ТВОЁ ИГРОВОЕ ИМЯ" slot on Log.png:
            y: 914-960 (top: 66.42%, height: 3.48%), x: 220-548 (left: 28.65%, width: 42.71%)
          */}
          <input
            type="text"
            value={name}
            readOnly={handleLocked}
            onFocus={handleInputFocus}
            onBlur={handleInputBlur}
            onChange={(e) => {
              if (!handleLocked) setName(e.target.value);
            }}
            placeholder="@username"
            maxLength={33}
            autoComplete="username"
            className="absolute bg-transparent text-white px-3 text-center text-sm md:text-base font-mono font-bold tracking-wider placeholder-gray-400/40 focus:outline-none rounded-lg selection:bg-[#00f0ff]/30"
            style={{
              left: "28.65%",
              top: "66.42%",
              width: "42.71%",
              height: "3.48%",
            }}
          />

          {/*
            2. Пароль Input
            Exact fit over the painted "ПАРОЛЬ" slot on Log.png:
            y: 1008-1054 (top: 73.26%, height: 3.48%), x: 220-548 (left: 28.65%, width: 42.71%)
          */}
          <input
            type="password"
            value={password}
            onFocus={handleInputFocus}
            onBlur={handleInputBlur}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            autoComplete="current-password"
            className="absolute bg-transparent text-white px-3 text-center text-sm md:text-base font-mono font-bold tracking-wider placeholder-gray-400/40 focus:outline-none rounded-lg selection:bg-[#00f0ff]/30"
            style={{
              left: "28.65%",
              top: "73.26%",
              width: "42.71%",
              height: "3.48%",
            }}
          />

          {/*
            3. Выбор цвета фишек
            Exact fit inside the 5 painted octagonal frames under "ВЫБЕРИ СВОЮ ФИШКУ":
            Frame centers Y: 84.08%, Centers X: [23.44%, 37.11%, 50.13%, 63.15%, 76.82%]
          */}
          {CYBERPUNK_COLORS.map((color, idx) => {
            const isSelected = selectedColor === color.hex;
            const leftPct = TOKEN_FRAME_CENTERS_X[idx] ?? 23.44 + idx * 13.3;
            return (
              <button
                key={color.hex}
                type="button"
                onClick={() => {
                  playSound("click");
                  setSelectedColor(color.hex);
                }}
                className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full flex items-center justify-center transition-all duration-300 group cursor-pointer"
                style={{
                  left: `${leftPct}%`,
                  top: "84.08%",
                  width: "6.8%",
                  height: "3.8%",
                }}
                title={color.name}
              >
                {/* Outer glowing halo ring when selected */}
                <div
                  className={`absolute inset-[-5px] rounded-full transition-all duration-300 ${
                    isSelected
                      ? "opacity-100 scale-110"
                      : "opacity-0 scale-75 group-hover:opacity-40"
                  }`}
                  style={{
                    boxShadow: `0 0 14px ${color.hex}, inset 0 0 8px ${color.hex}`,
                    border: `2px solid ${color.hex}`,
                  }}
                />

                {/* Inner neon token disc */}
                <div
                  className={`w-full h-full rounded-full transition-all duration-300 flex items-center justify-center ${
                    isSelected
                      ? "scale-100 ring-1 ring-white/80"
                      : "scale-85 opacity-60 group-hover:opacity-90"
                  }`}
                  style={{
                    backgroundColor: color.hex,
                    boxShadow: isSelected
                      ? `0 0 16px ${color.hex}, inset 0 0 4px #ffffff`
                      : `0 0 6px ${color.hex}`,
                  }}
                >
                  {/* Subtle inner core glow */}
                  {isSelected && (
                    <div className="w-2 h-2 rounded-full bg-white/90 shadow-[0_0_6px_#ffffff] animate-ping opacity-75" />
                  )}
                </div>
              </button>
            );
          })}

          {/*
            4. Кнопка "ВОЙТИ"
            Exact fit over the painted "ВОЙТИ" button frame on Log.png:
            y: 1242-1308 (top: 90.12%, height: 4.94%), x: 242-526 (left: 31.51%, width: 36.98%)
          */}
          <button
            type="submit"
            disabled={loading}
            className="absolute cursor-pointer rounded-xl flex items-center justify-center transition-all duration-300 focus:outline-none group active:scale-95"
            style={{
              left: "31.51%",
              top: "90.12%",
              width: "36.98%",
              height: "4.94%",
            }}
            title="Войти в игру"
          >
            {loading ? (
              <span className="w-full h-full flex items-center justify-center bg-black/85 rounded-xl text-[#00f0ff] font-mono font-black text-xs md:text-sm tracking-widest animate-pulse border border-[#00f0ff]/50 shadow-[0_0_15px_rgba(0,240,255,0.7)]">
                ВХОД...
              </span>
            ) : (
              <span className="w-full h-full flex items-center justify-center text-transparent hover:bg-amber-400/10 active:bg-amber-400/20 rounded-xl transition-colors">
                <span className="sr-only">ВОЙТИ</span>
              </span>
            )}
          </button>

          {/*
            5. Кнопка "ЗАПРОСИТЬ РЕГИСТРАЦИЮ"
            Positioned neatly right beneath the "ВОЙТИ" console button (at 95.6%)
          */}
          {!IS_STANDALONE_BUILD && (
            <button
              type="button"
              onClick={handleRequestRegistration}
              className="absolute left-1/2 -translate-x-1/2 bg-[#0B1426]/90 hover:bg-[#00f0ff]/20 text-[#00f0ff] hover:text-white border border-[#00f0ff]/40 rounded-lg px-3 py-1 flex items-center justify-center text-[8.5px] md:text-[9.5px] font-bold font-mono tracking-wider transition-all duration-200 z-30 shadow-[0_0_10px_rgba(0,240,255,0.25)] active:scale-95 cursor-pointer whitespace-nowrap"
              style={{
                top: "95.6%",
              }}
            >
              <span>ЗАПРОСИТЬ РЕГИСТРАЦИЮ</span>
            </button>
          )}
        </form>
      </div>
    </div>
  );
}
