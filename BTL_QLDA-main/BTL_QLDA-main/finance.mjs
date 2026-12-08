import Decimal from 'decimal.js';

const D = Decimal.clone({ precision: 40 });
const decimal = value => value === undefined || value === null || value === '' ? null : new D(value);
const calc = (fn, ...values) => values.some(v => v === null) ? null : fn(...values);
const ratio = (a, b) => calc((x, y) => y.gt(0) ? x.div(y).times(100) : null, a, b);
const display = (v, places) => v === null ? null : Number(v.toDecimalPlaces(places));
const MILLION = new D(1e6);
export const percent = (a, b) => display(ratio(decimal(a), decimal(b)), 4);

function monthsSince(dob, at) {
  const [y, m, d] = dob.split('-').map(Number), t = new Date(at);
  return (t.getUTCFullYear() - y) * 12 + (t.getUTCMonth() + 1 - m) - (t.getUTCDate() < d ? 1 : 0);
}

// Inverse of the EMI formula: the largest principal whose monthly payment fits within `payment`.
function principalFor(payment, months, r) {
  if (!payment.gt(0)) return new D(0);
  return r.isZero() ? payment.times(months) : payment.times(new D(1).minus(r.plus(1).pow(months.neg()))).div(r);
}

export function schedule(amount, months, annualRate) {
  const p = decimal(amount), n = Number(months), r = new D(annualRate).div(1200);
  if (!p?.gt(0) || !Number.isInteger(n) || n < 1) return [];
  const emi = r.isZero() ? p.div(n) : p.times(r).div(new D(1).minus(r.plus(1).pow(-n)));
  const years = [];
  let balance = p;
  for (let month = 1; month <= n; month++) {
    const interest = balance.times(r), principal = month === n ? balance : emi.minus(interest);
    balance = balance.minus(principal);
    if ((month - 1) % 12 === 0) years.push({ year: years.length + 1, principal: new D(0), interest: new D(0) });
    const row = years.at(-1); row.principal = row.principal.plus(principal); row.interest = row.interest.plus(interest); row.balance = balance;
  }
  return years.map(y => ({ year: y.year, principal: display(y.principal, 0), interest: display(y.interest, 0), balance: display(y.balance, 0) }));
}

export function assess({ personal = {}, loan = {}, finance = {}, property = {} }, criteria, at = new Date().toISOString()) {
  const [p, term, price, equity, value, main, other, expenses, debt, obligations] =
    [loan.amount, loan.months, loan.price, loan.equity, property.value, finance.income,
      finance.otherIncome, finance.expenses, finance.debt, finance.obligations].map(decimal);
  const r = new D(criteria.annualRate).div(1200);
  const emi = calc((principal, n) => {
    if (!principal.gt(0) || !n.gt(0) || loan.method !== 'EMI') return null;
    if (r.isZero()) return principal.div(n);
    const factor = r.plus(1).pow(n.neg());
    return principal.times(r).div(new D(1).minus(factor));
  }, p, term);
  const income = calc((a, b) => a.plus(b), main, other);
  const available = calc((i, e, d, o) => i.minus(e).minus(d).minus(o), income, expenses, debt, obligations);
  const totalDebt = calc((a, b) => a.plus(b), debt, emi);
  const dsrBase = calc((a, b, c) => a.minus(b).minus(c), income, expenses, obligations);
  const ageAtEnd = personal.dob && term ? new D(monthsSince(personal.dob, at)).plus(term).div(12) : null;
  const metrics = {
    income, available, emi, dti: ratio(totalDebt, income), ltv: ratio(p, value),
    equity: ratio(equity, price), cashflow: calc((a, b) => a.minus(b), available, emi),
    dsr: criteria.dsrEnabled ? ratio(totalDebt, dsrBase) : null, ageAtEnd,
  };
  const dsrChecked = criteria.dsrEnabled && criteria.dsr != null;
  const dsrUndefined = dsrChecked && dsrBase !== null && !dsrBase.gt(0);
  const checks = [
    ['DTI_MAX', metrics.dti, 'LTE', criteria.dti], ['LTV_MAX', metrics.ltv, 'LTE', criteria.ltv],
    ['EQUITY_MIN', metrics.equity, 'GTE', criteria.equity], ['TERM_MAX', term, 'LTE', criteria.term],
    ['CASHFLOW_MIN', metrics.cashflow, 'GT', criteria.cashflow],
    ...(dsrChecked ? [['DSR_MAX', metrics.dsr, 'LTE', criteria.dsr]] : []),
    ...(criteria.ageMax != null ? [['AGE_MAX', ageAtEnd, 'LTE', criteria.ageMax]] : []),
  ].map(([code, v, operator, threshold]) => ({
    code, value: display(v, code === 'AGE_MAX' ? 1 : 4), threshold, operator,
    outcome: code === 'DSR_MAX' && dsrUndefined ? 'FAILED' : v === null ? 'INCOMPLETE' :
      (operator === 'LTE' ? v.lte(threshold) : operator === 'GTE' ? v.gte(threshold) : v.gt(threshold)) ? 'PASSED' : 'FAILED',
  }));
  const outcome = checks.some(c => c.outcome === 'INCOMPLETE') ? 'INCOMPLETE' :
    checks.some(c => c.outcome === 'FAILED') ? 'FAILED' : 'PASSED';
  const limits = term?.gt(0) && loan.method === 'EMI' ? {
    ltv: calc(v => v.times(criteria.ltv).div(100), value),
    dti: calc((i, d) => principalFor(i.times(criteria.dti).div(100).minus(d), term, r), income, debt),
    cashflow: calc(a => principalFor(a.minus(criteria.cashflow), term, r), available),
    dsr: dsrChecked ? calc((b, d) => principalFor(b.times(criteria.dsr).div(100).minus(d), term, r), dsrBase, debt) : null,
  } : {};
  const known = Object.values(limits).filter(Boolean);
  const maxLoan = known.length ? D.min(...known).div(MILLION).floor().times(MILLION) : null;
  const warnings = [
    ...(income && !income.gt(0) ? ['Thu nhập không dương nên không thể tính DTI.'] : []),
    ...(dsrUndefined ? ['Thu nhập sau chi phí và nghĩa vụ khác không dương nên DSR không xác định.'] : []),
  ];
  return { outcome, annualRate: criteria.annualRate, criteriaVersion: criteria.version, formulaVersion: 'EMI-1', warnings,
    metrics: Object.fromEntries(Object.entries(metrics).map(([key, v]) => [key, display(v, ['dti','ltv','dsr','equity'].includes(key) ? 4 : key === 'ageAtEnd' ? 1 : 2)])), criteria: checks,
    suggestion: maxLoan === null ? null : { maxLoan: display(maxLoan, 0), minEquity: display(calc(x => x.times(criteria.equity).div(100), price), 0),
      limits: Object.fromEntries(Object.entries(limits).filter(([, v]) => v).map(([k, v]) => [k, display(v, 0)])) },
    schedule: schedule(loan.amount, loan.months, criteria.annualRate) };
}
