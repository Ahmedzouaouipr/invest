'use strict';
// Browser-only replacement for the Spring Boot REST API (demo use, data stays in this browser)
(() => {
  const KEY = 'investment-manager-v1';
  const OWNER = 'demo'; // single local owner; keeps data saved by the previous version
  const fail = (message, status = 409) => { throw Object.assign(new Error(message), { status }); };
  const round = (v, d = 3) => Math.round((v + Number.EPSILON) * 10 ** d) / 10 ** d;
  const sum = (list, f) => list.reduce((s, x) => s + f(x), 0);
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  let db;
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { /* kept in memory */ } };

  function load() {
    if (db) return;
    try { db = JSON.parse(localStorage.getItem(KEY)); } catch (e) { db = null; }
    if (db) return;
    db = { next: 100, portfolios: [], assets: [], transactions: [] };
    db.portfolios.push({ id: 1, owner: OWNER, name: 'Growth', description: 'Long-term equities and crypto' },
      { id: 2, owner: OWNER, name: 'Income', description: 'Bonds, funds and dividends' });
    [['NOVA', 'Nova Technologies', 'STOCK', 48.5], ['ATLB', 'Atlas Bank', 'STOCK', 27.8], ['GOV29', 'Government Bond 2029', 'BOND', 101.2],
      ['MEDF', 'Mediterranean Index Fund', 'FUND', 134.75], ['DCOIN', 'Demo Coin', 'CRYPTO', 890]]
      .forEach(([symbol, name, type, currentPrice], i) => db.assets.push({ id: i + 1, owner: OWNER, symbol, name, type, currentPrice }));
    [[1, 1, 'BUY', 200, 36.2, 12, 10], [1, 5, 'BUY', 6, 960, 25, 9], [2, 3, 'BUY', 80, 99.5, 15, 8], [2, 2, 'BUY', 300, 24.1, 18, 7],
      [2, 4, 'BUY', 50, 118, 10, 5], [1, 1, 'SELL', 50, 44, 8, 3], [2, 2, 'DIVIDEND', 300, 1.1, 0, 2], [1, 1, 'BUY', 40, 45.3, 6, 1]]
      .forEach(([portfolioId, assetId, type, quantity, price, fees, ago], i) => {
        const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - ago);
        db.transactions.push({ id: i + 1, owner: OWNER, portfolioId, assetId, type, quantity, price, fees, tradeDate: iso(d), note: '' });
      });
    save();
  }

  const mine = name => db[name].filter(x => x.owner === OWNER);
  const find = (name, id) => mine(name).find(x => x.id === id) || fail('Record not found', 404);
  const order = { BUY: 0, SELL: 1, DIVIDEND: 2 };
  const sorted = list => [...list].sort((a, b) => a.tradeDate.localeCompare(b.tradeDate) || a.id - b.id);

  // Weighted average cost, same rules as PortfolioCalculator.java
  function replay(list) {
    const positions = new Map();
    [...list].sort((a, b) => a.tradeDate.localeCompare(b.tradeDate) || order[a.type] - order[b.type]).forEach(t => {
      const key = t.portfolioId + ':' + t.assetId;
      if (!positions.has(key)) positions.set(key, { portfolioId: t.portfolioId, assetId: t.assetId, quantity: 0, cost: 0, realized: 0, dividends: 0 });
      const p = positions.get(key);
      const gross = t.quantity * t.price;
      if (t.type === 'BUY') { p.quantity = round(p.quantity + t.quantity, 6); p.cost += gross + t.fees; }
      else if (t.type === 'SELL') {
        if (t.quantity > p.quantity + 1e-9) fail(`Sale of ${t.quantity} on ${t.tradeDate} exceeds the quantity held (${p.quantity})`);
        const removed = p.cost * t.quantity / p.quantity;
        p.realized += gross - t.fees - removed;
        p.cost -= removed;
        p.quantity = round(p.quantity - t.quantity, 6);
      } else p.dividends += gross - t.fees;
    });
    return [...positions.values()];
  }

  const total = t => round(t.quantity * t.price + (t.type === 'BUY' ? t.fees : -t.fees));
  const view = t => ({ ...t, total: total(t), portfolio: find('portfolios', t.portfolioId).name, symbol: find('assets', t.assetId).symbol });

  function holdings() {
    return replay(mine('transactions')).filter(p => p.quantity > 0).map(p => {
      const a = find('assets', p.assetId);
      const marketValue = round(p.quantity * a.currentPrice);
      const cost = round(p.cost);
      return { ...p, portfolio: find('portfolios', p.portfolioId).name, symbol: a.symbol, name: a.name, type: a.type,
        currentPrice: a.currentPrice, averageCost: p.cost / p.quantity, cost, marketValue,
        profit: round(marketValue - cost), profitPercent: cost ? round((marketValue - cost) / cost * 100, 2) : 0 };
    }).sort((a, b) => b.marketValue - a.marketValue);
  }

  function dashboard() {
    const list = holdings();
    const positions = replay(mine('transactions'));
    const marketValue = round(sum(list, h => h.marketValue));
    const cost = round(sum(list, h => h.cost));
    const byType = {};
    list.forEach(h => { byType[h.type] = (byType[h.type] || 0) + h.marketValue; });
    const ledger = sorted(mine('transactions'));
    const invested = [];
    if (ledger.length) {
      const [year, month] = ledger[0].tradeDate.split('-').map(Number);
      const now = iso(new Date()).slice(0, 7);
      let running = 0;
      for (let d = new Date(year, month - 1, 1); iso(d).slice(0, 7) <= now; d.setMonth(d.getMonth() + 1)) {
        const key = iso(d).slice(0, 7);
        running += sum(ledger.filter(t => t.tradeDate.startsWith(key) && t.type !== 'DIVIDEND'), t => t.type === 'BUY' ? total(t) : -total(t));
        invested.push({ month: key, value: round(running) });
      }
    }
    return { marketValue, cost, unrealized: round(marketValue - cost), unrealizedPercent: cost ? round((marketValue - cost) / cost * 100, 2) : 0,
      realized: round(sum(positions, p => p.realized)), dividends: round(sum(positions, p => p.dividends)), holdings: list,
      allocation: Object.entries(byType).map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value),
      invested, recent: ledger.reverse().slice(0, 5).map(view) };
  }

  function write(resource, method, id, body) {
    const existing = id ? find(resource, id) : null;
    if (method === 'DELETE') {
      if (resource === 'portfolios' && mine('transactions').some(t => t.portfolioId === id)) fail("Delete this portfolio's transactions first");
      if (resource === 'assets' && mine('transactions').some(t => t.assetId === id)) fail('This asset has transactions and cannot be deleted');
      const remaining = db[resource].filter(x => x !== existing);
      if (resource === 'transactions') replay(remaining.filter(x => x.owner === OWNER));
      db[resource] = remaining;
      return;
    }
    const record = { ...body, id: id || db.next++, owner: OWNER };
    if (resource === 'portfolios') {
      record.name = record.name.trim() || fail('Name is required', 400);
    } else if (resource === 'assets') {
      record.symbol = record.symbol.trim().toUpperCase() || fail('Symbol is required', 400);
      record.name = record.name.trim() || fail('Name is required', 400);
      record.currentPrice = Number(record.currentPrice);
      if (mine('assets').some(a => a.symbol === record.symbol && a.id !== id)) fail(`Symbol ${record.symbol} already exists`);
    } else {
      ['portfolioId', 'assetId', 'quantity', 'price', 'fees'].forEach(k => { record[k] = Number(record[k]); });
      find('portfolios', record.portfolioId);
      find('assets', record.assetId);
      if (record.tradeDate > iso(new Date())) fail('The date cannot be in the future', 400);
      replay([...mine('transactions').filter(t => t.id !== id), record]);
    }
    if (existing) Object.assign(existing, record);
    else db[resource].push(record);
  }

  window.localApi = async (path, method, body) => {
    load();
    const [, resource, id] = path.split('/');
    if (method !== 'GET') { write(resource, method, id && Number(id), body); return save(); }
    if (resource === 'settings') return { currency: 'TND' };
    if (resource === 'dashboard') return dashboard();
    if (resource === 'assets') return mine('assets').sort((a, b) => a.symbol.localeCompare(b.symbol)).map(a => ({ ...a }));
    if (resource === 'transactions') return sorted(mine('transactions')).reverse().map(view);
    if (resource === 'portfolios') {
      const list = holdings();
      return mine('portfolios').sort((a, b) => a.name.localeCompare(b.name)).map(p => {
        const own = list.filter(h => h.portfolioId === p.id);
        const marketValue = sum(own, h => h.marketValue);
        const cost = sum(own, h => h.cost);
        return { ...p, marketValue, cost, profit: round(marketValue - cost) };
      });
    }
    return fail('Not found', 404);
  };
})();
