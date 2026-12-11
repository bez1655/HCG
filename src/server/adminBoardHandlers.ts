import type { Socket } from "socket.io";
import type { GameLog, GameState } from "../types";
import { normaliseHideAfterHours } from "../game/presence";
import { calibrateCellSchema, validate } from "../validation/schemas";

interface AdminBoardDependencies {
  getState: () => GameState;
  persistCalibration: (cellId: number, position: { x: number; y: number }) => void;
  addLog: (entry: GameLog) => void;
  saveState: () => void;
  broadcastState: () => void;
  broadcastSlices: (...slices: string[]) => void;
}

export function registerAdminBoardHandlers(
  socket: Socket,
  isAdmin: boolean,
  {
    getState,
    persistCalibration,
    addLog,
    saveState,
    broadcastState,
    broadcastSlices,
  }: AdminBoardDependencies
) {
  if (!isAdmin) return;

  socket.on("admin:calibrate_cell", (raw: unknown) => {
    const parsedCal = validate(calibrateCellSchema, raw);
    if (!parsedCal.ok) {
      socket.emit("error", parsedCal.error);
      return;
    }
    const cal = parsedCal.data;
    const cell = getState().cells.find((c) => c.id === cal.cellId);
    if (cell) {
      cell.x = cal.x;
      cell.y = cal.y;

      persistCalibration(cal.cellId, { x: cal.x, y: cal.y });
      saveState();
      broadcastState();
    }
  });

  /**
   * Через сколько часов бездействия убирать фишку с доски.
   *
   * Настройкой, а не константой: подходящий срок зависит от того, как
   * часто идёт игра. 0 выключает правило — доска показывает всех.
   */
  socket.on("admin:set_token_timeout", (rawHours: unknown) => {
    const hours = normaliseHideAfterHours(rawHours);
    getState().hideTokensAfterHours = hours;

    addLog({
      id: "token_timeout_" + Date.now(),
      message:
        hours > 0
          ? `⚙️ Фишки игроков скрываются после ${hours} ч без активности.`
          : "⚙️ Фишки игроков больше не скрываются: показываются все.",
      timestamp: new Date().toLocaleTimeString(),
      type: "admin",
    });

    saveState();
    broadcastSlices("logs", "meta");
  });

  // Admin toggle calibration mode
  socket.on("admin:toggle_calibration", (mode: boolean) => {
    getState().calibrationMode = mode;
    broadcastState();
  });

  // Admin select cell for calibration
  socket.on("admin:select_calibration_cell", (cellId: number | null) => {
    getState().selectedCalibrationCellId = cellId;
    broadcastState();
  });

  // Admin set board background image
  socket.on("admin:set_board_image", (image: string | null) => {
    getState().boardImage = image;
    addLog({
      id: "board_img_" + Date.now(),
      message: image ? "🖼️ Фоновое изображение карты обновлено!" : "🖼️ Установлен стандартный фон.",
      timestamp: new Date().toLocaleTimeString(),
      type: "admin",
    });
    saveState();
    broadcastState();
  });

  // Admin set login background
  socket.on("admin:set_login_background", (image: string | null) => {
    getState().loginBackground = image;
    addLog({
      id: "login_bg_" + Date.now(),
      message: image
        ? "🖼️ Фон экрана входа обновлен!"
        : "🖼️ Установлен стандартный фон экрана входа.",
      timestamp: new Date().toLocaleTimeString(),
      type: "admin",
    });
    saveState();
    broadcastState();
  });

  // Admin set rules background
  socket.on("admin:set_rules_background", (image: string | null) => {
    getState().rulesBackground = image;
    addLog({
      id: "rules_bg_" + Date.now(),
      message: image
        ? "🖼️ Фон экрана правил обновлен!"
        : "🖼️ Установлен стандартный фон экрана правил.",
      timestamp: new Date().toLocaleTimeString(),
      type: "admin",
    });
    saveState();
    broadcastState();
  });
}
