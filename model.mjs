export const platforms = ['DoorDash', 'Uber Eats', 'Instacart', 'Grubhub', 'Другое'];
export const dateKey = (date = new Date()) => {
  const local = new Date(+date - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
};
export const number = value => Number(value) || 0;
export const cents = value => Math.sign(value) * Math.round((Math.abs(value) + Number.EPSILON * Math.max(1, Math.abs(value))) * 100) / 100;

export function calculate(entry) {
  const miles = number(entry.miles);
  const hours = number(entry.seconds) / 3600;
  const gallons = entry.mpg > 0 ? miles / entry.mpg : 0;
  const fuel = cents(gallons * number(entry.gas));
  const extra = number(entry.extra);
  const gross = cents(platforms.reduce((sum, key) => sum + number(entry.pay?.[key]), extra));
  const expenses = number(entry.expenses);
  const profit = cents(gross - fuel - expenses);
  const deduction = cents(miles * number(entry.deductionRate) + number(entry.otherDeduction));
  const taxable = cents(Math.max(0, gross - deduction));
  const tax = cents(taxable * number(entry.taxRate) / 100);
  return { miles, hours, gallons, fuel, extra, gross, expenses, profit, deduction, taxable, tax, afterTax: cents(profit - tax), hourly: hours ? cents(profit / hours) : 0 };
}

export function aggregate(entries) {
  const result = calculate({});
  for (const entry of entries) {
    const row = calculate(entry);
    for (const key of Object.keys(result)) result[key] += row[key];
  }
  for (const key of ['fuel','extra','gross','expenses','profit','deduction','taxable','tax','afterTax']) result[key] = cents(result[key]);
  result.hourly = result.hours ? cents(result.profit / result.hours) : 0;
  return result;
}

export function periodRange(period, anchor) {
  const start = new Date(...anchor.split('-').map((v, i) => +v - (i === 1 ? 1 : 0)));
  const end = new Date(start);
  if (period === 'week') {
    start.setDate(start.getDate() - (start.getDay() + 6) % 7);
    end.setTime(+start);
    end.setDate(end.getDate() + 7);
  } else if (period === 'month') {
    start.setDate(1);
    end.setFullYear(start.getFullYear(), start.getMonth() + 1, 1);
  } else if (period === 'year') {
    start.setMonth(0, 1);
    end.setFullYear(start.getFullYear() + 1, 0, 1);
  } else end.setDate(end.getDate() + 1);
  return [dateKey(start), dateKey(end)];
}

export const elapsed = (timer, now = Date.now()) => timer.seconds + (timer.startedAt === null ? 0 : Math.max(0, Math.floor((now - timer.startedAt) / 1000)));

const numericFields = ['seconds','miles','mpg','gas','extra','expenses','deductionRate','otherDeduction','taxRate'];
export function validEntry(entry) {
  return !!entry && typeof entry.id === 'string' && !!entry.id && typeof entry.date === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(entry.date) && Number.isFinite(Date.parse(entry.date)) &&
    new Date(entry.date).toISOString().slice(0,10) === entry.date &&
    numericFields.every(key => Number.isFinite(entry[key]) && entry[key] >= 0) && entry.taxRate <= 100 &&
    (!entry.miles || entry.mpg > 0) && entry.pay &&
    platforms.every(key => Number.isFinite(entry.pay[key]) && entry.pay[key] >= 0) &&
    typeof entry.notes === 'string';
}
