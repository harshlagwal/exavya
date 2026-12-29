import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

interface SubjectDatum {
  subject_name: string;
  average_percentage: number;
}

export function SubjectPerformanceChart({ subjects }: { subjects: SubjectDatum[] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={subjects}>
        <CartesianGrid strokeDasharray="3 3" stroke="#E2E7EF" />
        <XAxis dataKey="subject_name" tick={{ fontSize: 11, fill: "#64748B" }} />
        <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: "#64748B" }} />
        <Tooltip />
        <Bar
          dataKey="average_percentage"
          name="Average %"
          fill="#1877F2"
          radius={[6, 6, 0, 0]}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}
