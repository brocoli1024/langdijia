"use client";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
export function FundChart({
  income,
  spent,
  incomeLabel,
  expenseLabel,
}: {
  income: number;
  spent: number;
  incomeLabel: string;
  expenseLabel: string;
}) {
  return (
    <div
      style={{ height: 170, width: "100%" }}
      aria-label={
        incomeLabel + " NT$ " + income + " · " + expenseLabel + " NT$ " + spent
      }
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={[
            { name: incomeLabel, amount: income },
            { name: expenseLabel, amount: spent },
          ]}
          layout="vertical"
        >
          <XAxis type="number" allowDecimals={false} />
          <YAxis type="category" dataKey="name" width={135} />
          <Tooltip />
          <Bar
            dataKey="amount"
            fill="#476b4a"
            radius={[0, 8, 8, 0]}
            name="TWD"
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
