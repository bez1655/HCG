// Keep the existing CommonJS entry point while importing explicit Node APIs.
void (async () => {
  const [
    { default: fs },
    { default: path },
    { default: assert },
    { default: ts },
    { createRequire },
    { tmpdir },
    { cwd },
    { log },
  ] = await Promise.all([
    import("node:fs"),
    import("node:path"),
    import("node:assert/strict"),
    import("typescript"),
    import("node:module"),
    import("node:os"),
    import("node:process"),
    import("node:console"),
  ]);
  const root = cwd();
  let files = 0,
    checks = 0;
  const errors = [];
  const visit = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (["node_modules", "dist", ".git", "data"].includes(e.name)) continue;
      let f = path.join(dir, e.name);
      if (e.isDirectory()) visit(f);
      else if (/\.(tsx?|mts|cts)$/.test(f) && !f.endsWith(".d.ts")) {
        files++;
        const source = ts.createSourceFile(
          f,
          fs.readFileSync(f, "utf8"),
          ts.ScriptTarget.Latest,
          true,
          f.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS
        );
        for (const d of source.parseDiagnostics)
          errors.push(f + ": " + ts.flattenDiagnosticMessageText(d.messageText, " "));
      }
    }
  };
  visit(root);
  assert.deepEqual(errors, []);
  // Load with CommonJS in a separate temporary tree to avoid package type=module.
  const tmp = fs.mkdtempSync(path.join(tmpdir(), "hcg-smoke-"));
  const loadFixture = createRequire(path.join(tmp, "fixture.cjs"));
  try {
    const copy = (src, dst) => {
      fs.mkdirSync(dst, { recursive: true });
      for (const e of fs.readdirSync(src, { withFileTypes: true })) {
        const a = path.join(src, e.name),
          b = path.join(dst, e.name);
        if (e.isDirectory()) copy(a, b);
        else if (e.name.endsWith(".ts") && !e.name.endsWith(".test.ts"))
          fs.writeFileSync(
            b.replace(/\.ts$/, ".js"),
            ts.transpileModule(fs.readFileSync(a, "utf8"), {
              compilerOptions: {
                module: ts.ModuleKind.CommonJS,
                target: ts.ScriptTarget.ES2022,
                esModuleInterop: true,
              },
            }).outputText
          );
        else if (e.name.endsWith(".json")) fs.copyFileSync(a, b);
      }
    };
    copy(path.join(root, "src/game"), path.join(tmp, "game"));
    fs.writeFileSync(
      path.join(tmp, "types.js"),
      ts.transpileModule(fs.readFileSync(path.join(root, "src/types.ts"), "utf8"), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
      }).outputText
    );
    const r = loadFixture(tmp + "/game/rules.js"),
      d = loadFixture(tmp + "/game/dropBoxes.server.js"),
      pr = loadFixture(tmp + "/game/prizes.js"),
      enc = loadFixture(tmp + "/game/encounters.js"),
      loy = loadFixture(tmp + "/game/loyalty.js"),
      pub = loadFixture(tmp + "/game/publicPlayer.server.js"),
      b = loadFixture(tmp + "/game/data/cells.json");
    const eq = (a, z) => {
      assert.deepEqual(a, z);
      checks++;
    };
    const m = (from, steps, feverActive = false) =>
      r.resolveMove({ cell: from, name: "test" }, steps, b, { feverActive });
    eq(
      b.map((c) => c.id),
      Array.from({ length: 65 }, (_, i) => i)
    );
    eq(new Set(b.map((c) => `${c.x},${c.y}`)).size, 65);
    eq(enc.BOSS_CELL_IDS, [16, 32, 48, 63]);
    eq(enc.QUEST_CELL_IDS, [6, 20, 36, 50]);
    eq(enc.MERCHANT_CELL_IDS, [10, 26, 44, 58]);
    eq(r.DROP_BOX_CELL_IDS, [12, 28, 42, 53]);
    eq(enc.getEncounterType(64), null);
    eq(m(10, 2).finalCell, 9);
    eq(m(10, 2).isDropBox, true);
    eq(m(3, 1, true).awardedBonus.value, 2000);
    eq(m(3, 1, true).awardedBonus.extra, "СКИДКА 2000");
    eq(m(9, 1, true).awardedBonus.value, 2300);
    eq(m(24, 1, true).awardedBonus.value, 4600);
    eq(m(63, 1, true).awardedBonus.value, 13800);
    eq(m(64, 3).finalCell, 3);
    eq(pr.keepBetterPrize(m(48, 1, true).awardedBonus, m(9, 1).awardedBonus).active.value, 2300);
    for (const n of [21, 33, 45]) eq(m(n - 1, 1).extraRoll, true);
    eq([0, 3, 8, 15, 25].map(loy.getLoyaltyDiscountPercent), [0, 3, 5, 7, 10]);
    const opts = d.generateDropBoxOptions();
    eq(opts.length, 3);
    eq(
      opts.every((o) => o.type === "promo" && !o.promoCode),
      true
    );
    eq(d.issueDropCoupon(opts[0]).promoCode.startsWith("HAP-"), true);
    eq(d.issueDropCoupon(opts[0]).promoCode === d.issueDropCoupon(opts[0]).promoCode, false);
    const player = {
      id: "private",
      name: "@private",
      alias: "Сайфер",
      role: "player",
      cell: 12,
      color: "#fff",
      isOnline: true,
      lastRoll: 2,
      skipNextTurn: false,
      telegramId: 123,
      activeBonus: { name: "КРИСТАЛЛ", receivedAt: 1 },
      prizeLog: [],
      pendingDropBox: { cellId: 12, options: opts },
    };
    const other = pub.playerForViewer(player, "other");
    eq(other.id === "private", false);
    eq(other.name, "Сайфер");
    eq(other.activeBonus, undefined);
    eq(other.prizeLog, undefined);
    eq(other.telegramId, undefined);
    eq(other.pendingDropBox, undefined);
    eq(pub.playerForViewer(player, "private").activeBonus, player.activeBonus);
    eq(pub.playerForViewer(player, "private").pendingDropBox.options, []);
    log(`PASS: ${files} TypeScript/TSX files parsed; ${checks} targeted runtime assertions.`);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})();
