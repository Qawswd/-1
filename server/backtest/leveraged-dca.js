'use strict';

// leveraged-dca.js — '모든 걸 버리고 TQQQ 매달 20만 원 무지성 적립 · 하락장엔 더 많이'를 실제 가격으로 잰다(2026-11-21 오너 — 다른 대화방 제안).
// TQQQ(나스닥 100 의 하루 수익 × 3)는 2010-02 에 생겼다. 닷컴 붕괴(2000~02)를 보려면 QQQ(1999-03~) 하루 수익으로 '가짜 TQQQ'를 만든다:
//   가짜 TQQQ 하루 = 3 × QQQ 하루 수익 − 비용/252(비용 = 운용 보수 + 빌린 두 배 몫 이자, 기본 연 5% — --cost 로 바꾼다)
//   진짜 TQQQ 기록(2010~)이 있으면 같은 기간 가짜와 나란히 놓아 비용 가정이 맞는지 먼저 보인다.
// 적립: 매달 첫 거래일 종가에 20만 원(--monthly). '하락장엔 더 많이' = 그날 QQQ 가 200일선 아래면 두 배(--dip 2).
// 견주는 것: A TQQQ 적립 · B TQQQ 적립 + 하락장 두 배 · C QQQ 적립(레버리지 없음) · D QQQ 적립 + 하락장 두 배.
// 보는 것: 넣은 돈 대비 끝 금액(배수) · 넣은 돈 대비 가장 나빴던 때(계좌 ÷ 그때까지 넣은 돈의 최저) · 계좌 고점 대비 최대 하락.
// 시작한 달마다 10년(--years) 굴린 모든 경우의 최악 · 중간 + 정해 둔 세 구간(2000-01 · 2010-02 · 2021-11 시작 → 지금).
// --midterm [--monthly 250000]: 중간선거 해 5/15 팔고 12/11 다시(대표님 안) vs 안 팔기 vs 사기만 쉬기 — 세금 포함 · 데이터 fetch-stocks.js --from 1950 ^IXIC · 아래 midtermCompare
// --irregular [--monthly 250000]: 들쭉날쭉 넣기(40 · 50 · 20 · 70 · 10 · 25만 + 가끔 5만) vs ① 같은 총액 매달 똑같이 ② 기본(25만)만 — 아래 irregularCompare
// --buyday [--monthly 250000]: 며칠에 살까(1 · 5 · 10 · 11 · 15 · 20 · 25일) — 아래 buyDayCompare
// --thresholds [--monthly 250000] [--boost 400000]: 하락장 기준(TQQQ 산 뒤 고점 −20 ~ −70%) 고르기 — 아래 thresholdCompare
// --income [--monthly 250000] [--boost 400000]: 같은 월급으로 꾸준히 vs 아껴 두었다가 하락장에(하락장 기준 200일선 아래 · 고점 −20%) — 아래 incomeCompare
// 데이터(서버): node server/backtest/fetch-stocks.js --from 1995 QQQ TQQQ
// 세금 · 환율 · 매매 수수료는 빼고 본다(넷 모두 같은 조건). 연구용 — 레버리지 ETF 는 docs/08 '절대 하지 않는 것'에 있다.

const fs = require('fs');
const path = require('path');
const E = require('./engine');
const FS = require('./fetch-stocks');
const G = require('./ma-grid');

const DAY = 86400000;
const ymd = (t) => new Date(t).toISOString().slice(0, 10);
const man = (won) => `${Math.round(won / 10000).toLocaleString('en-US')}만`;
const p1 = (x) => (x == null || !Number.isFinite(x) ? '-' : `${Math.round(x * 10) / 10}`);

function load(dir, sym) {
  const p = path.join(dir, `${FS.fileKey(sym)}-1d.csv`);
  if (!fs.existsSync(p)) return null;
  const rows = E.parseCandleCsv(fs.readFileSync(p, 'utf8'));
  return FS.looksDaily(rows) ? rows : null;
}

// QQQ 일봉 → 같은 날짜의 가짜 3배 가격(첫날 1)
function synthLeveraged(bars, { mult = 3, costAnnual = 0.05 } = {}) {
  const out = [{ t: bars[0].t, c: 1 }];
  for (let i = 1; i < bars.length; i++) {
    const r = bars[i].c / bars[i - 1].c - 1;
    const prev = out[i - 1].c;
    out.push({ t: bars[i].t, c: Math.max(0, prev * (1 + mult * r - costAnnual / 252)) });
  }
  return out;
}

// 매달 첫 거래일 · 그날 QQQ 가 200일선 아래면 dip 배
function dca(prices, { from, to = Infinity, monthly = 200000, dip = 1, below = null } = {}) {
  let units = 0;
  let invested = 0;
  let lastMonth = null;
  let peak = 0;
  let maxDd = 0;
  let worstRatio = Infinity;
  let worstAt = null;
  let value = 0;
  for (let i = 0; i < prices.length; i++) {
    const p = prices[i];
    if (p.t < from || p.t > to) continue;
    const m = ymd(p.t).slice(0, 7);
    if (m !== lastMonth) {
      lastMonth = m;
      const amt = monthly * (dip > 1 && below && below[i] ? dip : 1);
      if (p.c > 0) {
        units += amt / p.c;
        invested += amt;
      }
    }
    value = units * p.c;
    if (invested > 0) {
      const ratio = value / invested;
      if (ratio < worstRatio) {
        worstRatio = ratio;
        worstAt = p.t;
      }
    }
    peak = Math.max(peak, value);
    if (peak > 0) maxDd = Math.max(maxDd, 1 - value / peak);
  }
  return { invested, value, multiple: invested > 0 ? value / invested : null, worstRatio: Number.isFinite(worstRatio) ? worstRatio : null, worstAt, maxDd };
}

function cagr(prices, from, to) {
  const xs = prices.filter((p) => p.t >= from && p.t <= to);
  if (xs.length < 2 || !(xs[0].c > 0)) return null;
  const yrs = (xs[xs.length - 1].t - xs[0].t) / (365.25 * DAY);
  return yrs > 0 ? (Math.pow(xs[xs.length - 1].c / xs[0].c, 1 / yrs) - 1) * 100 : null;
}

function maxDrawdown(prices, from, to) {
  let peak = 0;
  let dd = 0;
  for (const p of prices) {
    if (p.t < from || p.t > to) continue;
    peak = Math.max(peak, p.c);
    if (peak > 0) dd = Math.max(dd, 1 - p.c / peak);
  }
  return dd * 100;
}

function quantile(xs, q) {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.floor(q * (s.length - 1)))] : null;
}

function run({ qqq, tqqq = null, costAnnual = 0.05, monthly = 200000, dip = 2, years = 10, log }) {
  const lev = synthLeveraged(qqq, { costAnnual });
  const sma = G.maSeries(qqq.map((b) => b.c), 200);
  const below = qqq.map((b, i) => sma[i] != null && b.c < sma[i]);
  const qPrices = qqq.map((b) => ({ t: b.t, c: b.c }));
  const start0 = qqq[200].t; // 200일선이 생긴 뒤부터
  const end = qqq[qqq.length - 1].t;
  log(`■ TQQQ 무지성 적립 vs QQQ 적립 — 매달 ${man(monthly)} 원(하락장 = QQQ 가 200일선 아래인 달은 ${dip}배) · 가짜 TQQQ = QQQ 하루 × 3 − 연 ${p1(costAnnual * 100)}% 비용 · 세금·환율·수수료 없음`);
  if (tqqq && tqqq.length > 300) {
    const f = tqqq[0].t;
    log(`  비용 가정 확인(진짜 TQQQ ${ymd(f)} ~ ${ymd(end)}): 진짜 1년 평균 ${p1(cagr(tqqq.map((b) => ({ t: b.t, c: b.c })), f, end))}% · 최대 하락 −${p1(maxDrawdown(tqqq, f, end))}% / 가짜 ${p1(cagr(lev, f, end))}% · −${p1(maxDrawdown(lev, f, end))}% — 둘이 가까우면 2000 년대 가짜 값도 믿을 만하다`);
  } else log('  (진짜 TQQQ 기록 없음 — 비용 가정 확인은 fetch-stocks.js --from 2010 TQQQ 뒤에)');
  log(`  그냥 한 번에 샀다면(${ymd(start0)} ~ ${ymd(end)}): QQQ 1년 평균 ${p1(cagr(qPrices, start0, end))}% · 최대 하락 −${p1(maxDrawdown(qPrices, start0, end))}% / 가짜 TQQQ ${p1(cagr(lev, start0, end))}% · −${p1(maxDrawdown(lev, start0, end))}%`);
  const variants = [
    ['A TQQQ 적립', lev, 1],
    ['B TQQQ 적립 + 하락장 두 배', lev, dip],
    ['C QQQ 적립(레버리지 없음)', qPrices, 1],
    ['D QQQ 적립 + 하락장 두 배', qPrices, dip],
  ];
  const fixed = [['2000-01 시작(닷컴 붕괴 직전)', Date.parse('2000-01-03')], ['2010-02 시작(TQQQ 생긴 때)', Date.parse('2010-02-11')], ['2021-11 시작(최근 고점)', Date.parse('2021-11-01')]].filter(([, t]) => t >= start0);
  for (const [label, from] of fixed) {
    log(`  [${label} → ${ymd(end)}]`);
    for (const [name, prices, d] of variants) {
      const r = dca(prices, { from, monthly, dip: d, below });
      log(`    ${name}: 넣은 돈 ${man(r.invested)} → 지금 ${man(r.value)}(${p1(r.multiple)}배) · 넣은 돈 대비 가장 나빴던 때 ${p1((r.worstRatio - 1) * 100)}%(${r.worstAt ? ymd(r.worstAt) : '-'}) · 계좌 고점 대비 최대 하락 −${p1(r.maxDd * 100)}%`);
    }
  }
  // 시작한 달마다 years 년
  const starts = [];
  for (let t = start0; t + years * 365.25 * DAY <= end; ) {
    starts.push(t);
    const d = new Date(t);
    t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
  }
  log(`  [시작한 달마다 ${years}년 — ${starts.length}가지(${starts.length ? `${ymd(starts[0]).slice(0, 7)} ~ ${ymd(starts[starts.length - 1]).slice(0, 7)}` : '-'})]`);
  const out = {};
  for (const [name, prices, d] of variants) {
    const rs = starts.map((from) => dca(prices, { from, to: from + years * 365.25 * DAY, monthly, dip: d, below }));
    const mult = rs.map((r) => r.multiple);
    const worst = rs.map((r) => r.worstRatio);
    const loseEnd = rs.filter((r) => r.multiple < 1).length;
    out[name] = { mult, worst, loseEnd };
    if (!rs.length) continue;
    const wi = mult.indexOf(Math.min(...mult));
    log(`    ${name}: 끝에 넣은 돈의 최악 ${p1(Math.min(...mult))}배(${ymd(starts[wi]).slice(0, 7)} 시작) · 10% ${p1(quantile(mult, 0.1))}배 · 중간 ${p1(quantile(mult, 0.5))}배 · 최고 ${p1(Math.max(...mult))}배 | 끝에 넣은 돈보다 적었던 경우 ${loseEnd}/${rs.length} | 도중에 넣은 돈 대비 가장 나빴던 때 최악 ${p1((Math.min(...worst) - 1) * 100)}% · 중간 ${p1((quantile(worst, 0.5) - 1) * 100)}%`);
  }
  log('  읽는 법: 배수는 넣은 돈 전체 대비(1배 = 본전). \'도중에 가장 나빴던 때\'는 그때까지 넣은 돈 대비 계좌가 얼마나 빠져 있었나 — 그 순간에도 매달 사고 하락장엔 두 배로 살 수 있었을지 본다.');
  return out;
}

// --income(2026-11-21 오너 '매달 꾸준히 같은 금액이 좋을까? 하락장 기준은?'): 넣을 수 있는 돈이 정해져 있을 때 같은 월급으로 견준다.
//   꾸준히: 매달 월급 전부 · 아껴 두기: 평소 달은 절반만 사고 절반은 현금, 하락장 달엔 그달 월급 + 모아 둔 현금 전부.
//   하락장 기준 두 가지: ① QQQ 종가가 200일선 아래(신호에 이미 나옴) ② QQQ 가 그때까지 최고가에서 −20% 넘게 빠짐(흔히 말하는 약세장).
//   재는 것: 끝에 (주식 + 현금) ÷ 그때까지 받은 월급 합 · 도중에 가장 나빴던 때 · 하락장 달 수.
function incomePlan(prices, dipFlags, { from, to = Infinity, income = 250000, mode = 'steady' } = {}) {
  let units = 0;
  let cash = 0;
  let paid = 0;
  let lastMonth = null;
  let worst = Infinity;
  let wealth = 0;
  let dips = 0;
  for (let i = 0; i < prices.length; i++) {
    const p = prices[i];
    if (p.t < from || p.t > to) continue;
    const m = ymd(p.t).slice(0, 7);
    if (m !== lastMonth) {
      lastMonth = m;
      paid += income;
      let amt = income;
      if (mode === 'reserve') {
        if (dipFlags[i]) {
          amt = income + cash;
          cash = 0;
          dips += 1;
        } else {
          amt = income / 2;
          cash += income / 2;
        }
      }
      if (p.c > 0) units += amt / p.c;
      else cash += amt;
    }
    wealth = units * p.c + cash;
    if (paid > 0) worst = Math.min(worst, wealth / paid);
  }
  return { paid, wealth, cash, multiple: paid > 0 ? wealth / paid : null, worstRatio: Number.isFinite(worst) ? worst : null, dips };
}

function incomeCompare({ qqq, costAnnual = 0.05, income = 250000, years = 10, log }) {
  const lev = synthLeveraged(qqq, { costAnnual });
  const qPrices = qqq.map((b) => ({ t: b.t, c: b.c }));
  const sma = G.maSeries(qqq.map((b) => b.c), 200);
  const d200 = qqq.map((b, i) => sma[i] != null && b.c < sma[i]);
  let hi = 0;
  const dd20 = qqq.map((b) => {
    hi = Math.max(hi, b.c);
    return b.c <= hi * 0.8;
  });
  const start0 = qqq[200].t;
  const end = qqq[qqq.length - 1].t;
  const plans = [
    ['꾸준히 매달 전부 — TQQQ', lev, null, 'steady'],
    ['아껴 두기 · 하락장 = 200일선 아래 — TQQQ', lev, d200, 'reserve'],
    ['아껴 두기 · 하락장 = 고점 −20% — TQQQ', lev, dd20, 'reserve'],
    ['(참고) 꾸준히 매달 전부 — QQQ', qPrices, null, 'steady'],
  ];
  log(`\n■ 같은 월급(매달 ${man(income)} 원)으로 — 꾸준히 vs 아껴 두었다가 하락장에 · 끝 = (주식 + 현금) ÷ 받은 월급 합`);
  log(`  하락장 달 비율(${ymd(start0).slice(0, 7)} ~): 200일선 아래 ${p1((d200.filter((x, i) => i >= 200).filter(Boolean).length / (d200.length - 200)) * 100)}%(거래일) · 고점 −20% ${p1((dd20.filter((x, i) => i >= 200).filter(Boolean).length / (dd20.length - 200)) * 100)}%`);
  const fixed = [['2000-01 시작', Date.parse('2000-01-03')], ['2010-02 시작', Date.parse('2010-02-11')], ['2021-11 시작', Date.parse('2021-11-01')]].filter(([, t]) => t >= start0);
  for (const [label, from] of fixed) {
    log(`  [${label} → ${ymd(end)}]`);
    for (const [name, prices, flags, mode] of plans) {
      const r = incomePlan(prices, flags, { from, income, mode });
      log(`    ${name}: 받은 월급 ${man(r.paid)} → 지금 ${man(r.wealth)}(${p1(r.multiple)}배${r.cash > 0 ? ` · 그중 현금 ${man(r.cash)}` : ''}) · 도중에 가장 나빴던 때 ${p1((r.worstRatio - 1) * 100)}%${mode === 'reserve' ? ` · 하락장 달 ${r.dips}번` : ''}`);
    }
  }
  const starts = [];
  for (let t = start0; t + years * 365.25 * DAY <= end; ) {
    starts.push(t);
    const d = new Date(t);
    t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
  }
  log(`  [시작한 달마다 ${years}년 — ${starts.length}가지]`);
  const out = {};
  for (const [name, prices, flags, mode] of plans) {
    const rs = starts.map((from) => incomePlan(prices, flags, { from, to: from + years * 365.25 * DAY, income, mode }));
    const mult = rs.map((r) => r.multiple);
    const worst = rs.map((r) => r.worstRatio);
    out[name] = { mid: quantile(mult, 0.5), q10: quantile(mult, 0.1), min: Math.min(...mult), lose: rs.filter((r) => r.multiple < 1).length, worstMid: quantile(worst, 0.5), worstMin: Math.min(...worst) };
    const o = out[name];
    log(`    ${name}: 끝 최악 ${p1(o.min)}배 · 10% ${p1(o.q10)}배 · 중간 ${p1(o.mid)}배 | 받은 월급보다 적음 ${o.lose}/${rs.length} | 도중에 가장 나빴던 때 최악 ${p1((o.worstMin - 1) * 100)}% · 중간 ${p1((o.worstMid - 1) * 100)}%`);
  }
  // 미리 정한 고르는 법(docs/07): 아껴 두기는 꾸준히보다 중간과 10% 가 둘 다 높아야 채택 — 아니면 꾸준히(더 단순)
  const base = out[plans[0][0]];
  const ok = plans.slice(1, 3).map(([name]) => [name, out[name]]).filter(([, o]) => o.mid >= base.mid && o.q10 >= base.q10).sort((a, b) => b[1].mid - a[1].mid);
  log(`  판정(docs/07 — 아껴 두기가 꾸준히보다 10년 중간 · 10% 둘 다 높아야): ${ok.length ? `→ ${ok[0][0]}` : '→ 꾸준히 매달 전부(더 단순하고 더 나음)'}`);
  return out;
}

// 하락장엔 더 넣기(오너 2026-11-21 '고점 기준 −40% 밑이면 40만, 다시 위로 오면 25만'): 평소 base, 하락장 달엔 boost — 차이는 밖(저축)에서 가져온다.
//   넣은 돈이 달라지니 '넣은 돈 대비 배수'로 견주고, 밖에서 더 가져와야 했던 돈 · 하락장 달이 가장 길게 이어진 달 수도 적는다.
// ddSince: flags 대신 '산 뒤(이 구간 시작 뒤) 그 상품의 최고가'에서 ddSince 넘게 빠진 달 — 가짜 TQQQ 는 1999 년부터 이어 붙인 값이라
//   2000 년 고점을 끝내 다시 못 넘어 '처음부터 쌓은 최고가'로 재면 2010 년 이후도 늘 −40% 아래로 잡힌다(2026-11-21 첫 실행에서 발견 — 하락장 달 202/202).
//   진짜 TQQQ 는 2010 년에 새로 시작했으니, 산 뒤의 최고가로 재는 쪽이 실제로 대표님이 보는 값에 가깝다.
function boostPlan(prices, flags, { from, to = Infinity, base = 250000, boost = 400000, ddSince = null } = {}) {
  let hiSince = 0;
  let units = 0;
  let invested = 0;
  let months = 0;
  let boosted = 0;
  let run = 0;
  let maxRun = 0;
  let lastMonth = null;
  let worst = Infinity;
  let value = 0;
  for (let i = 0; i < prices.length; i++) {
    const p = prices[i];
    if (p.t < from || p.t > to) continue;
    hiSince = Math.max(hiSince, p.c);
    const m = ymd(p.t).slice(0, 7);
    if (m !== lastMonth) {
      lastMonth = m;
      months += 1;
      const deep = ddSince != null ? hiSince > 0 && p.c <= hiSince * (1 - ddSince) : !!(flags && flags[i]);
      if (deep) {
        boosted += 1;
        run += 1;
        maxRun = Math.max(maxRun, run);
      } else run = 0;
      const amt = deep ? boost : base;
      if (p.c > 0) units += amt / p.c;
      invested += amt;
    }
    value = units * p.c;
    if (invested > 0) worst = Math.min(worst, value / invested);
  }
  return { invested, value, multiple: invested > 0 ? value / invested : null, worstRatio: Number.isFinite(worst) ? worst : null, boosted, maxRun, months, extra: invested - base * months };
}

// 그때까지 최고가에서 dd 넘게 빠졌나(처음부터 쌓은 최고가)
function belowPeak(prices, dd) {
  let hi = 0;
  return prices.map((p) => {
    hi = Math.max(hi, p.c);
    return hi > 0 && p.c <= hi * (1 - dd);
  });
}

function boostCompare({ qqq, costAnnual = 0.05, base = 250000, boost = 400000, years = 10, log }) {
  const lev = synthLeveraged(qqq, { costAnnual });
  const qPrices = qqq.map((b) => ({ t: b.t, c: b.c }));
  const start0 = qqq[200].t;
  const end = qqq[qqq.length - 1].t;
  const plans = [
    ['꾸준히 매달 ' + man(base), null],
    ['TQQQ 가 (산 뒤) 고점 −40% 아래인 달 ' + man(boost), null, 0.4],
    ['QQQ 가 고점 −40% 아래인 달 ' + man(boost), belowPeak(qPrices, 0.4)],
    ['QQQ 가 고점 −20% 아래인 달 ' + man(boost), belowPeak(qPrices, 0.2)],
  ];
  log(`\n■ 하락장엔 더 넣기 — TQQQ 적립 · 평소 ${man(base)} · 하락장 달 ${man(boost)}(차이는 저축에서) · 넣은 돈 대비 배수로 견준다`);
  const fixed = [['2000-01 시작', Date.parse('2000-01-03')], ['2010-02 시작', Date.parse('2010-02-11')], ['2021-11 시작', Date.parse('2021-11-01')]].filter(([, t]) => t >= start0);
  for (const [label, from] of fixed) {
    log(`  [${label} → ${ymd(end)}]`);
    for (const [name, flags, ddSince] of plans) {
      const r = boostPlan(lev, flags, { from, base, boost, ddSince });
      log(`    ${name}: 넣은 돈 ${man(r.invested)} → 지금 ${man(r.value)}(${p1(r.multiple)}배) · 도중에 가장 나빴던 때 ${p1((r.worstRatio - 1) * 100)}%${flags || ddSince != null ? ` · 하락장 달 ${r.boosted}/${r.months}(가장 길게 ${r.maxRun}달 연속) · 저축에서 더 가져온 돈 ${man(r.extra)}` : ''}`);
    }
  }
  const starts = [];
  for (let t = start0; t + years * 365.25 * DAY <= end; ) {
    starts.push(t);
    const d = new Date(t);
    t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
  }
  log(`  [시작한 달마다 ${years}년 — ${starts.length}가지]`);
  const out = {};
  for (const [name, flags, ddSince] of plans) {
    const rs = starts.map((from) => boostPlan(lev, flags, { from, to: from + years * 365.25 * DAY, base, boost, ddSince }));
    const mult = rs.map((r) => r.multiple);
    const worst = rs.map((r) => r.worstRatio);
    const o = (out[name] = { mid: quantile(mult, 0.5), q10: quantile(mult, 0.1), min: Math.min(...mult), lose: rs.filter((r) => r.multiple < 1).length, worstMid: quantile(worst, 0.5), worstMin: Math.min(...worst), extraMax: Math.max(...rs.map((r) => r.extra)), runMax: Math.max(...rs.map((r) => r.maxRun)) });
    log(`    ${name}: 끝 최악 ${p1(o.min)}배 · 10% ${p1(o.q10)}배 · 중간 ${p1(o.mid)}배 | 넣은 돈보다 적음 ${o.lose}/${rs.length} | 도중에 가장 나빴던 때 최악 ${p1((o.worstMin - 1) * 100)}% · 중간 ${p1((o.worstMid - 1) * 100)}%${flags || ddSince != null ? ` | 10년 안에 저축에서 더 가져온 돈 최대 ${man(o.extraMax)} · 하락장 달 최장 ${o.runMax}달 연속` : ''}`);
  }
  const b = out[plans[0][0]];
  const ok = plans.slice(1).map(([name]) => [name, out[name]]).filter(([, o]) => o.mid >= b.mid && o.q10 >= b.q10).sort((x, y) => y[1].mid - x[1].mid);
  log(`  판정(docs/07 — 넣은 돈 대비 10년 중간 · 10% 둘 다 꾸준히 이상이어야): ${ok.length ? `→ ${ok[0][0]}(대신 저축에서 최대 ${man(ok[0][1].extraMax)} 필요)` : '→ 꾸준히(더 넣어도 넣은 돈 대비로는 나아지지 않음)'}`);
  return out;
}

// --thresholds(2026-11-21 오너 '−40% 가 최선일까? 제일 좋은 기준을 분석해줘'): 하락장 기준을 TQQQ 가 산 뒤 최고가에서
//   −20 · −30 · −40 · −50 · −60 · −70% 아래인 달로 바꿔 가며(평소 base · 하락장 달 boost) 같은 10년 · 시작한 달마다로 잰다.
//   고르는 법(docs/07, 결과 전): ① 넣은 돈 대비 10년 중간 · 10% 가 둘 다 꾸준히 이상 ② 이웃 기준(±10%p)도 ① — 한 점만 좋은 건 운
//   ③ 그중 중간이 가장 높은 것, 0.2배 안에서 비슷하면 저축이 덜 드는 것(10년 안에 더 꺼낸 돈 최대가 작은 것). 없으면 '더 넣기 없이 꾸준히'.
const THRESHOLDS = Object.freeze([0.2, 0.3, 0.4, 0.5, 0.6, 0.7]);

function thresholdCompare({ qqq, costAnnual = 0.05, base = 250000, boost = 400000, years = 10, thresholds = THRESHOLDS, log }) {
  const lev = synthLeveraged(qqq, { costAnnual });
  const start0 = qqq[200].t;
  const end = qqq[qqq.length - 1].t;
  const starts = [];
  for (let t = start0; t + years * 365.25 * DAY <= end; ) {
    starts.push(t);
    const d = new Date(t);
    t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
  }
  const summarize = (ddSince) => {
    const rs = starts.map((from) => boostPlan(lev, null, { from, to: from + years * 365.25 * DAY, base, boost: ddSince == null ? base : boost, ddSince }));
    const mult = rs.map((r) => r.multiple);
    const worst = rs.map((r) => r.worstRatio);
    const extras = rs.map((r) => r.extra);
    return { mid: quantile(mult, 0.5), q10: quantile(mult, 0.1), min: Math.min(...mult), lose: rs.filter((r) => r.multiple < 1).length, worstMid: quantile(worst, 0.5), extraMax: Math.max(...extras), extraMid: quantile(extras, 0.5), runMax: Math.max(...rs.map((r) => r.maxRun)), boostShare: rs.reduce((a, r) => a + r.boosted, 0) / Math.max(1, rs.reduce((a, r) => a + r.months, 0)) };
  };
  log(`\n■ 하락장 기준 고르기 — TQQQ 적립 · 평소 ${man(base)} · TQQQ 가 산 뒤 최고가에서 기준보다 더 빠진 달 ${man(boost)} · 시작한 달마다 ${years}년 ${starts.length}가지 · 넣은 돈 대비 배수`);
  const steady = summarize(null);
  log(`  꾸준히(더 넣기 없음): 중간 ${p1(steady.mid)}배 · 10% ${p1(steady.q10)}배 · 최악 ${p1(steady.min)}배 · 넣은 돈보다 적음 ${steady.lose}/${starts.length} · 도중 가장 나빴던 때 중간 ${p1((steady.worstMid - 1) * 100)}%`);
  const rows = thresholds.map((dd) => ({ dd, ...summarize(dd) }));
  for (const r of rows) {
    const fixed = [['2000', Date.parse('2000-01-03')], ['2010', Date.parse('2010-02-11')], ['2021-11', Date.parse('2021-11-01')]].map(([l, f]) => `${l} ${p1(boostPlan(lev, null, { from: f, base, boost, ddSince: r.dd }).multiple)}`).join(' · ');
    log(`  −${Math.round(r.dd * 100)}%: 중간 ${p1(r.mid)}배 · 10% ${p1(r.q10)}배 · 최악 ${p1(r.min)}배 · 넣은 돈보다 적음 ${r.lose} · 도중 가장 나빴던 때 중간 ${p1((r.worstMid - 1) * 100)}% | 하락장 달 비율 ${p1(r.boostShare * 100)}% · 최장 ${r.runMax}달 연속 · 10년 안에 저축에서 더 꺼낸 돈 중간 ${man(r.extraMid)} · 최대 ${man(r.extraMax)} | 시작 지금까지 배수 ${fixed}`);
  }
  const passes = (r) => r && r.mid >= steady.mid && r.q10 >= steady.q10;
  const ok = rows.filter((r, i) => passes(r) && (i === 0 || passes(rows[i - 1])) && (i === rows.length - 1 || passes(rows[i + 1])));
  ok.sort((a, b) => b.mid - a.mid);
  let pick = ok[0] || null;
  if (pick) {
    const near = ok.filter((r) => pick.mid - r.mid <= 0.2).sort((a, b) => a.extraMax - b.extraMax);
    pick = near[0];
  }
  log(`  판정(docs/07 — 꾸준히 이상 · 이웃도 · 중간 최고 · 0.2배 안이면 저축 덜 드는 쪽): ${pick ? `→ −${Math.round(pick.dd * 100)}%(중간 ${p1(pick.mid)}배 · 저축 최대 ${man(pick.extraMax)})` : '→ 기준 없이 꾸준히(어느 기준도 이웃까지 꾸준히를 넘지 못함)'}`);
  return { steady, rows, pick };
}

// --buyday(2026-11-21 오너 '며칠에 사는 게 가장 적당할까'): 매달 같은 금액을 그달 D 일(또는 그 뒤 첫 거래일) 종가에 산다 — D 만 바꿔 같은 10년 · 시작한 달마다.
function dcaOnDay(prices, { from, to = Infinity, monthly = 250000, day = 1 } = {}) {
  let worst = 0; // 도중 가장 나빴던 때: 평가액 − 넣은 돈(원)
  let worstPct = 0;
  let units = 0;
  let invested = 0;
  let bought = null;
  let value = 0;
  for (const p of prices) {
    if (p.t < from || p.t > to) continue;
    const ym = ymd(p.t).slice(0, 7);
    if (bought !== ym && new Date(p.t).getUTCDate() >= day && p.c > 0) {
      bought = ym;
      units += monthly / p.c;
      invested += monthly;
    }
    value = units * p.c;
    if (invested > 0) {
      worst = Math.min(worst, value - invested);
      worstPct = Math.min(worstPct, value / invested - 1);
    }
  }
  return { invested, value, multiple: invested > 0 ? value / invested : null, worst, worstPct };
}

function buyDayCompare({ qqq, costAnnual = 0.05, monthly = 250000, years = 10, days = [1, 5, 10, 11, 15, 20, 25], log }) {
  const lev = synthLeveraged(qqq, { costAnnual });
  const start0 = qqq[200].t;
  const end = qqq[qqq.length - 1].t;
  const starts = [];
  for (let t = start0; t + years * 365.25 * DAY <= end; ) {
    starts.push(t);
    const d = new Date(t);
    t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
  }
  log(`\n■ 며칠에 살까 — TQQQ 매달 ${man(monthly)} 원 · 그달 D 일(쉬는 날이면 그 뒤 첫 거래일) · 시작한 달마다 ${years}년 ${starts.length}가지`);
  const out = [];
  for (const day of days) {
    const rs = starts.map((from) => dcaOnDay(lev, { from, to: from + years * 365.25 * DAY, monthly, day }));
    const mult = rs.map((r) => r.multiple);
    const r = { day, mid: quantile(mult, 0.5), q10: quantile(mult, 0.1), min: Math.min(...mult) };
    out.push(r);
    log(`  ${String(day).padStart(2)}일: 중간 ${p1(r.mid)}배 · 10% ${p1(r.q10)}배 · 최악 ${p1(r.min)}배`);
  }
  const mids = out.map((r) => r.mid);
  log(`  가장 높은 날과 낮은 날 차이: 중간 ${p1(Math.max(...mids) - Math.min(...mids))}배 — 작으면 '아무 날이나 같다'(월급 다음 날로 정하면 된다)`);
  return out;
}

// --irregular(2026-11-24 오너 '여윳돈이 생겨 더 넣거나 덜 넣으면 불리한지 — 12월 40 · 1월 50 · 2월 20 · 3월 70 · 4월 10 · 5월 25만, 중간중간 5만씩, 넣은 돈은 절대 안 뺀다'):
//   그 금액 순서를 매달 11일에 되풀이하고, 달마다 아무 날 두 번 5만 원씩 더(씨앗 고정 난수) — 같은 기간 같은 총액을 매달 똑같이 나눠 넣은 것과 견준다.
//   넣은 돈 대비 배수가 같으면 '들쭉날쭉해도 불리하지 않다'. 시작한 달마다 10년.
function irregularPlan(prices, { from, to = Infinity, schedule = [400000, 500000, 200000, 700000, 100000, 250000], extra = 50000, extrasPerMonth = 2, seed = 7, day = 11 } = {}) {
  const U = require('./stock-universe');
  const r = U.rng(seed);
  let units = 0;
  let invested = 0;
  let k = 0;
  let bought = null;
  let month = null;
  let extraDays = [];
  let value = 0;
  let worst = 0;
  let worstPct = 0;
  for (const p of prices) {
    if (p.t < from || p.t > to) continue;
    const d = new Date(p.t);
    const ym = ymd(p.t).slice(0, 7);
    if (ym !== month) {
      month = ym;
      // 1 ~ 25일 — 달 끝에 거래일이 없어 그달 5만 원이 빠지는 일 없게
      extraDays = Array.from({ length: extrasPerMonth }, () => 1 + Math.floor(r() * 25));
    }
    if (!(p.c > 0)) continue;
    if (bought !== ym && d.getUTCDate() >= day) {
      bought = ym;
      const amt = schedule[k % schedule.length];
      k += 1;
      units += amt / p.c;
      invested += amt;
    }
    // 그날이 5만 원 넣는 날이면(그 날짜 이후 첫 거래일 한 번)
    const dd = d.getUTCDate();
    extraDays = extraDays.filter((x) => {
      if (dd >= x) {
        units += extra / p.c;
        invested += extra;
        return false;
      }
      return true;
    });
    value = units * p.c;
    if (invested > 0) {
      worst = Math.min(worst, value - invested);
      worstPct = Math.min(worstPct, value / invested - 1);
    }
  }
  return { invested, value, multiple: invested > 0 ? value / invested : null, months: k, worst, worstPct };
}

function irregularCompare({ qqq, costAnnual = 0.05, years = 10, log, schedule, extra = 50000, extrasPerMonth = 2, base = 250000 }) {
  const lev = synthLeveraged(qqq, { costAnnual });
  const start0 = qqq[200].t;
  const end = qqq[qqq.length - 1].t;
  const starts = [];
  for (let t = start0; t + years * 365.25 * DAY <= end; ) {
    starts.push(t);
    const d = new Date(t);
    t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
  }
  const sched = schedule || [400000, 500000, 200000, 700000, 100000, 250000];
  log(`\n■ 들쭉날쭉 넣기 vs 매달 똑같이 — TQQQ · 매달 11일 ${sched.map((x) => x / 10000).join(' · ')}만 원 되풀이 + 달마다 아무 날 ${extrasPerMonth}번 ${extra / 10000}만 원 · 같은 총액을 매달 똑같이 나눈 것과 · 넣은 돈은 안 뺀다`);
  const one = (from, to) => {
    const ir = irregularPlan(lev, { from, to, schedule: sched, extra, extrasPerMonth, seed: Math.floor(from / DAY) });
    const steady = dcaOnDay(lev, { from, to, monthly: ir.months ? ir.invested / ir.months : 0, day: 11 });
    return { ir, steady };
  };
  for (const [label, from] of [['2000-01 시작', Date.parse('2000-01-03')], ['2010-02 시작', Date.parse('2010-02-11')], ['2021-11 시작', Date.parse('2021-11-01')]].filter(([, t]) => t >= start0)) {
    const { ir, steady } = one(from, Infinity);
    log(`  [${label} → ${ymd(end)}] 들쭉날쭉: 넣은 돈 ${man(ir.invested)} → ${man(ir.value)}(${p1(ir.multiple)}배) · 똑같이: ${man(steady.invested)} → ${man(steady.value)}(${p1(steady.multiple)}배)`);
  }
  const rs = starts.map((from) => one(from, from + years * 365.25 * DAY));
  const diff = rs.map((x) => x.ir.multiple / x.steady.multiple - 1);
  const irM = rs.map((x) => x.ir.multiple);
  const stM = rs.map((x) => x.steady.multiple);
  const better = diff.filter((x) => x > 0).length;
  log(`  [시작한 달마다 ${years}년 — ${starts.length}가지] 들쭉날쭉 중간 ${p1(quantile(irM, 0.5))}배 · 10% ${p1(quantile(irM, 0.1))}배 · 최악 ${p1(Math.min(...irM))}배 / 똑같이 중간 ${p1(quantile(stM, 0.5))}배 · 10% ${p1(quantile(stM, 0.1))}배 · 최악 ${p1(Math.min(...stM))}배`);
  log(`    들쭉날쭉이 더 나았던 경우 ${better}/${starts.length} · 차이(넣은 돈 대비) 중간 ${p1(quantile(diff, 0.5) * 100)}% · 가장 나빴을 때 ${p1(Math.min(...diff) * 100)}% · 가장 좋았을 때 +${p1(Math.max(...diff) * 100)}%`);
  log('  읽는 법: 차이가 ±몇 % 안이고 반반이면 \'들쭉날쭉해도 불리하지 않다\' — 결과를 정하는 건 넣은 총액과 안 빼는 것.');

  // 2) 대표님 '같은 총액이 아니더라도 여윳돈이 있으면 넣는 거야'(2026-11-24): 위 계획 그대로 vs 약속한 기본(매달 11일 base 만)
  //    더 넣은 돈(계획 − 기본)이 10년 뒤 몇 배가 됐는지 = (계획 끝 금액 − 기본 끝 금액) ÷ (계획 넣은 돈 − 기본 넣은 돈)
  log(`\n■ 여윳돈 더 넣기 vs ${man(base)} 원만 — 위 계획 그대로(넣은 총액이 더 많다) vs 매달 11일 ${man(base)} 원만 · 더 넣은 돈은 몇 배가 됐나 · 나쁠 때 원으로 얼마나 빠졌나`);
  const two = (from, to) => {
    const ir = irregularPlan(lev, { from, to, schedule: sched, extra, extrasPerMonth, seed: Math.floor(from / DAY) });
    const b = dcaOnDay(lev, { from, to, monthly: base, day: 11 });
    const addIn = ir.invested - b.invested;
    return { ir, b, addIn, addM: addIn > 0 ? (ir.value - b.value) / addIn : null };
  };
  for (const [label, from] of [['2000-01 시작', Date.parse('2000-01-03')], ['2010-02 시작', Date.parse('2010-02-11')], ['2021-11 시작', Date.parse('2021-11-01')]].filter(([, t]) => t >= start0)) {
    const x = two(from, Infinity);
    log(`  [${label} → ${ymd(end)}] 여윳돈 넣기: ${man(x.ir.invested)} → ${man(x.ir.value)} · ${man(base)} 원만: ${man(x.b.invested)} → ${man(x.b.value)} · 더 넣은 ${man(x.addIn)} → ${man(x.ir.value - x.b.value)}(${p1(x.addM)}배) · 도중 가장 빠졌을 때 ${man(x.ir.worst)} vs ${man(x.b.worst)}`);
  }
  const ts = starts.map((from) => two(from, from + years * 365.25 * DAY));
  const q = (xs) => `중간 ${man(quantile(xs, 0.5))} · 10% ${man(quantile(xs, 0.1))} · 최악 ${man(Math.min(...xs))}`;
  const addMs = ts.map((x) => x.addM).filter((x) => x != null);
  const baseMs = ts.map((x) => x.b.multiple);
  log(`  [시작한 달마다 ${years}년 — ${ts.length}가지] 넣은 돈 여윳돈 넣기 중간 ${man(quantile(ts.map((x) => x.ir.invested), 0.5))} vs ${man(base)} 원만 ${man(quantile(ts.map((x) => x.b.invested), 0.5))}`);
  log(`    끝 금액 — 여윳돈 넣기 ${q(ts.map((x) => x.ir.value))} / ${man(base)} 원만 ${q(ts.map((x) => x.b.value))} · 여윳돈 넣기가 더 많았던 경우 ${ts.filter((x) => x.ir.value > x.b.value).length}/${ts.length}`);
  log(`    더 넣은 돈의 배수 중간 ${p1(quantile(addMs, 0.5))}배 · 10% ${p1(quantile(addMs, 0.1))}배 · 최악 ${p1(Math.min(...addMs))}배 / 기본 돈의 배수 중간 ${p1(quantile(baseMs, 0.5))}배 · 10% ${p1(quantile(baseMs, 0.1))}배 · 최악 ${p1(Math.min(...baseMs))}배`);
  log(`    도중 가장 빠졌을 때(평가액 − 넣은 돈) — 여윳돈 넣기 ${q(ts.map((x) => x.ir.worst))} / ${man(base)} 원만 ${q(ts.map((x) => x.b.worst))}`);
  log('  읽는 법: 더 넣은 돈의 배수가 기본 돈 배수와 비슷하면 \'더 넣어도 불리하지 않다 — 넣은 만큼 더 불어난다\'. 대신 나쁠 때 원으로 빠지는 돈도 같이 커진다(위 줄).');
  return { rs, diff, ts };
}

// --midterm(2026-12-08 대표님 '나스닥은 중간선거 해마다 흔들렸다 — 이번도. 중간선거 해 5월 중순에 익절하고 12월까지 쉬었다가 다시 사자'):
//   A 지금 판(안 팔기 · 매달 11일) · B 대표님 안(중간선거 해 = 4로 나눠 2 남는 해 · 5월 15일 뒤 첫 거래일에 전부 팔고 · 12월 11일 뒤 첫 거래일에 모아 둔 돈 전부로 다시 · 쉬는 동안 월급은 현금으로 모은다)
//   C 덜 센 안(안 팔고 같은 기간 사기만 쉬었다가 12월 11일에 한꺼번에). 날짜는 하나만 미리 정했다(5/15 · 12/11) — 날짜를 이리저리 바꿔 가장 좋은 걸 고르지 않는다.
//   세금: 해외 주식 양도세 — 한 해 이익(손실과 합쳐서)에서 250만 원 빼고 22%. B 는 팔 때마다, 셋 다 끝에 다 판다고 치고 '세금 뒤'를 같이 본다.
//   데이터: 나스닥 종합(^IXIC 1971~ · 배당 없는 지수라 셋 모두 조금 낮게 나온다)으로 중간선거 13번 + QQQ(1999~). 하루 3배 − 연 5% 로 만든 가짜 TQQQ(횡보 깎임 포함).
const isMidterm = (y) => y % 4 === 2;
const mdOf = (d) => (d.getUTCMonth() + 1) * 100 + d.getUTCDate();

function midtermPlan(prices, { from, to = Infinity, monthly = 250000, mode = 'hold', sellMD = 515, buyMD = 1211, day = 11, taxRate = 0.22, deduct = 2500000 } = {}) {
  let units = 0;
  let cash = 0;
  let invested = 0;
  let basis = 0;
  let value = 0;
  let worst = 0;
  let paid = 0;
  let lastMonth = null;
  let soldYear = null;
  let lastY = null;
  let sales = 0;
  const yearGain = new Map();
  const yearTax = new Map();
  // 그해 이익을 더하고, 그해 세금이 얼마 더(또는 덜) 나오는지
  const realize = (y, gain) => {
    const g = (yearGain.get(y) || 0) + gain;
    yearGain.set(y, g);
    const due = Math.max(0, g - deduct) * taxRate;
    const t = due - (yearTax.get(y) || 0);
    yearTax.set(y, due);
    return t;
  };
  for (const p of prices) {
    if (p.t < from || p.t > to || !(p.c > 0)) continue;
    const d = new Date(p.t);
    const y = d.getUTCFullYear();
    const md = mdOf(d);
    lastY = y;
    const out = mode !== 'hold' && isMidterm(y) && md >= sellMD && md < buyMD;
    if (mode === 'sell' && out && soldYear !== y) {
      soldYear = y;
      if (units > 0) {
        const proceeds = units * p.c;
        const t = realize(y, proceeds - basis);
        cash += proceeds - t;
        paid += t;
        units = 0;
        basis = 0;
        sales += 1;
      }
    }
    const ym = y * 100 + d.getUTCMonth();
    if (lastMonth !== ym && d.getUTCDate() >= day) {
      lastMonth = ym;
      cash += monthly;
      invested += monthly;
    }
    if (!out && cash > 0) {
      units += cash / p.c;
      basis += cash;
      cash = 0;
    }
    value = units * p.c + cash;
    if (invested > 0) worst = Math.min(worst, value - invested);
  }
  const endTax = units > 0 && lastY != null ? realize(lastY, value - cash - basis) : 0; // 끝에 다 판다면
  const afterTax = value - endTax;
  return { invested, value, afterTax, multiple: invested > 0 ? value / invested : null, afterTaxMultiple: invested > 0 ? afterTax / invested : null, paid, worst, sales };
}

// 중간선거 해마다 5/15 → 12/11(B 가 쉬는 동안) 지수 · 가짜 3배 수익
function midtermWindows(bars, lev, { sellMD = 515, buyMD = 1211 } = {}) {
  const at = (xs, y, md) => xs.find((b) => new Date(b.t).getUTCFullYear() === y && mdOf(new Date(b.t)) >= md);
  const years = [...new Set(bars.map((b) => new Date(b.t).getUTCFullYear()))].filter(isMidterm);
  const rows = [];
  for (const y of years) {
    const a = at(bars, y, sellMD);
    if (!a || a.t < bars[0].t + 30 * DAY) continue;
    const b = at(bars, y, buyMD) || null;
    const last = b || bars[bars.length - 1];
    if (new Date(last.t).getUTCFullYear() !== y || last.t <= a.t) continue;
    const la = lev.find((x) => x.t === a.t);
    const lb = lev.find((x) => x.t === last.t);
    rows.push({ y, done: !!b, idx: last.c / a.c - 1, lev: la && lb && la.c > 0 ? lb.c / la.c - 1 : null, toT: last.t });
  }
  return rows;
}

function midtermCompare({ series, costAnnual = 0.05, years = 10, monthly = 250000, log }) {
  const pct = (x) => (x == null ? '-' : `${x >= 0 ? '+' : '−'}${Math.abs(x * 100).toFixed(1)}%`);
  log(`\n■ 중간선거 해 쉬기 — 대표님 안(2026-12-08): 중간선거 해(4년마다 — … · 2018 · 2022 · 2026) 5월 15일에 TQQQ 전부 팔고 12월 11일에 다시 · 매달 11일 ${man(monthly)} 원 · 세금 = 한 해 이익 − 250만 원의 22%`);
  const out = {};
  for (const [label, bars] of series) {
    if (!bars || bars.length < 400) {
      log(`  [${label}] 일봉 없음 — node server/backtest/fetch-stocks.js --from 1950 ^IXIC`);
      continue;
    }
    const lev = synthLeveraged(bars, { costAnnual });
    const rows = midtermWindows(bars, lev);
    log(`\n  [${label} ${ymd(bars[0].t).slice(0, 4)}~ · 가짜 3배] 중간선거 해 5/15 → 12/11 (B 가 쉬는 동안 — 마이너스면 B 가 피한 것 · 플러스면 놓친 것)`);
    for (const r of rows) log(`    ${r.y}${r.done ? '' : `(진행 중 · ${ymd(r.toT)} 까지)`}  지수 ${pct(r.idx)} · 3배 ${pct(r.lev)}`);
    const done = rows.filter((r) => r.done);
    const neg = (xs) => xs.filter((r) => r.lev < 0).length;
    const half = Math.ceil(done.length / 2);
    const h1 = done.slice(0, half);
    const h2 = done.slice(half);
    log(`    3배가 마이너스였던 해 ${neg(done)}/${done.length}` + (h1.length && h2.length ? ` · 앞 절반(${h1[0].y}~${h1[h1.length - 1].y}) ${neg(h1)}/${h1.length} · 뒤 절반(${h2[0].y}~${h2[h2.length - 1].y}) ${neg(h2)}/${h2.length}` : '') + ` · 3배 중간 ${pct(quantile(done.map((r) => r.lev), 0.5))}`);
    const start0 = bars[Math.min(bars.length - 1, 200)].t;
    const end = bars[bars.length - 1].t;
    const starts = [];
    for (let t = start0; t + years * 365.25 * DAY <= end; ) {
      starts.push(t);
      const d = new Date(t);
      t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
    }
    const res = starts.map((from) => {
      const to = from + years * 365.25 * DAY;
      return { A: midtermPlan(lev, { from, to, monthly, mode: 'hold' }), B: midtermPlan(lev, { from, to, monthly, mode: 'sell' }), C: midtermPlan(lev, { from, to, monthly, mode: 'pause' }) };
    });
    const q3 = (xs) => `중간 ${p1(quantile(xs, 0.5))}배 · 10% ${p1(quantile(xs, 0.1))}배 · 최악 ${p1(Math.min(...xs))}배`;
    log(`  [시작한 달마다 ${years}년 — ${starts.length}가지 · 넣은 돈 대비] 세금 전 / 세금 뒤(끝에 다 팔았다면)`);
    for (const [k, name] of [['A', 'A 지금 판(안 팔기)'], ['B', 'B 5월 팔고 12월 다시'], ['C', 'C 안 팔고 사기만 쉬기']]) {
      const xs = res.map((r) => r[k]);
      log(`    ${name}: ${q3(xs.map((x) => x.multiple))} / 세금 뒤 ${q3(xs.map((x) => x.afterTaxMultiple))} · 도중 가장 빠졌을 때 중간 ${man(quantile(xs.map((x) => x.worst), 0.5))} · 최악 ${man(Math.min(...xs.map((x) => x.worst)))}` + (k === 'B' ? ` · 도중 낸 세금 중간 ${man(quantile(xs.map((x) => x.paid), 0.5))}` : ''));
    }
    const beat = (k) => res.filter((r) => r[k].afterTaxMultiple > r.A.afterTaxMultiple).length;
    log(`    세금 뒤 A 보다 나았던 경우 — B ${beat('B')}/${res.length} · C ${beat('C')}/${res.length}`);
    out[label] = { rows, res };
  }
  log('\n  읽는 법(docs/07 에 먼저 정함): B(또는 C)가 ① 나스닥 1971~ 10년에서 세금 뒤 중간 · 10% 둘 다 A 보다 높고 ② 5/15 → 12/11 3배가 마이너스인 해가 3분의 2 이상 · 앞 절반 · 뒤 절반 각각 절반 넘게 ③ QQQ 1999~ 로도 ①과 같은 방향일 때만 바꾼다. 아니면 지금 판(안 팔기).');
  return out;
}

function main() {
  const argv = process.argv.slice(2);
  const arg = (k, d) => (argv.indexOf(k) >= 0 ? argv[argv.indexOf(k) + 1] : d);
  const dir = path.resolve(arg('--dir', FS.OUT_DIR));
  const qqq = load(dir, 'QQQ');
  if (!qqq || qqq.length < 400) return console.log('QQQ 일봉 없음 — 먼저 node server/backtest/fetch-stocks.js --from 1995 QQQ TQQQ');
  const log = (s = '') => console.log(s);
  if (argv.includes('--midterm')) return midtermCompare({ series: [['나스닥 종합 ^IXIC', load(dir, '^IXIC')], ['QQQ', qqq]], costAnnual: Number(arg('--cost', 5)) / 100, years: Number(arg('--years', 10)), monthly: Number(arg('--monthly', 250000)), log });
  if (argv.includes('--irregular')) return irregularCompare({ qqq, costAnnual: Number(arg('--cost', 5)) / 100, years: Number(arg('--years', 10)), base: Number(arg('--monthly', 250000)), log });
  if (argv.includes('--buyday')) return buyDayCompare({ qqq, costAnnual: Number(arg('--cost', 5)) / 100, monthly: Number(arg('--monthly', 250000)), years: Number(arg('--years', 10)), log });
  if (argv.includes('--thresholds')) return thresholdCompare({ qqq, costAnnual: Number(arg('--cost', 5)) / 100, base: Number(arg('--monthly', 250000)), boost: Number(arg('--boost', 400000)), years: Number(arg('--years', 10)), log });
  if (argv.includes('--income')) {
    incomeCompare({ qqq, costAnnual: Number(arg('--cost', 5)) / 100, income: Number(arg('--monthly', 250000)), years: Number(arg('--years', 10)), log });
    boostCompare({ qqq, costAnnual: Number(arg('--cost', 5)) / 100, base: Number(arg('--monthly', 250000)), boost: Number(arg('--boost', 400000)), years: Number(arg('--years', 10)), log });
    return;
  }
  run({ qqq, tqqq: load(dir, 'TQQQ'), costAnnual: Number(arg('--cost', 5)) / 100, monthly: Number(arg('--monthly', 200000)), dip: Number(arg('--dip', 2)), years: Number(arg('--years', 10)), log });
}

if (require.main === module) main();

module.exports = { midtermPlan, midtermWindows, midtermCompare, isMidterm, irregularPlan, irregularCompare, dcaOnDay, buyDayCompare, synthLeveraged, dca, cagr, maxDrawdown, run, incomePlan, incomeCompare, boostPlan, belowPeak, boostCompare, thresholdCompare, THRESHOLDS };
