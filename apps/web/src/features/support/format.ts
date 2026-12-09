const formatMoney = new Intl.NumberFormat('en-PK', { style: 'currency', currency: 'PKR', maximumFractionDigits: 2 });
export const pkr = (paisa: number) => formatMoney.format(paisa / 100);
