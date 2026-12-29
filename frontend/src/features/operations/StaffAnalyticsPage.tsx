import { useQuery } from "@tanstack/react-query";
import { Activity, Fingerprint, ShieldCheck, Users } from "lucide-react";
import { useRef } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { OperationsLayout } from "../../app/layouts/OperationsLayout";
import { Card, CardBody, CardHeader } from "../../components/ui/Card";
import { CountUpNumber } from "../../components/ui/CountUpNumber";
import { apiRequest } from "../../lib/api/client";
import { useDashboardMotion } from "../../lib/motion/useDashboardMotion";

interface VisitorAnalyticsResponse {
  total_visits: number;
  unique_visitors: number;
  candidate_visits: number;
  staff_visits: number;
  daily: { date: string; visits: number; unique_visitors: number }[];
  top_paths: { path: string; visits: number }[];
  by_role: { role_scope: string; visits: number }[];
}

export function StaffAnalyticsPage() {
  const dashRef = useRef<HTMLDivElement>(null);
  useDashboardMotion(dashRef, {
    header: "[data-dash='header']",
    kpis: "[data-dash='kpi']",
    cards: "[data-dash='card']",
  });

  const analyticsQuery = useQuery({
    queryKey: ["staff-visitor-analytics"],
    queryFn: () => apiRequest<VisitorAnalyticsResponse>("/staff/analytics/visitors"),
    retry: false,
  });

  const data = analyticsQuery.data;

  return (
    <OperationsLayout title="Visitor & Device Analytics">
      <div ref={dashRef} className="flex flex-col gap-6">
        <div data-dash="header">
          <h2 className="text-2xl font-semibold tracking-tight text-[#14233B]">
            Visitor &amp; FingerprintJS Analytics
          </h2>
          <p className="mt-1 text-sm text-[#5B6779]">
            Live browser fingerprint visitor tracking across public, candidate, and staff portals (last 14 days).
          </p>
        </div>

        {/* 4-Column Telemetry Strip */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div data-dash="kpi" className="rounded-xl border border-[#E2E7EF] bg-white px-5 py-4 flex items-center gap-3.5 transition-transform duration-150 md:hover:-translate-y-0.5 motion-reduce:transition-none">
            <Activity className="h-5 w-5 text-[#1877F2] shrink-0" />
            <div>
              <p className="text-xs text-[#5B6779]">Total Portal Visits</p>
              <p className="mt-0.5 text-xl font-semibold text-[#14233B] tabular-nums">
                <CountUpNumber value={data?.total_visits ?? 0} />
              </p>
            </div>
          </div>
          <div data-dash="kpi" className="rounded-xl border border-[#E2E7EF] bg-white px-5 py-4 flex items-center gap-3.5 transition-transform duration-150 md:hover:-translate-y-0.5 motion-reduce:transition-none">
            <Fingerprint className="h-5 w-5 text-[#0F766E] shrink-0" />
            <div>
              <p className="text-xs text-[#5B6779]">Unique Fingerprints</p>
              <p className="mt-0.5 text-xl font-semibold text-[#14233B] tabular-nums">
                <CountUpNumber value={data?.unique_visitors ?? 0} />
              </p>
            </div>
          </div>
          <div data-dash="kpi" className="rounded-xl border border-[#E2E7EF] bg-white px-5 py-4 flex items-center gap-3.5 transition-transform duration-150 md:hover:-translate-y-0.5 motion-reduce:transition-none">
            <Users className="h-5 w-5 text-[#1877F2] shrink-0" />
            <div>
              <p className="text-xs text-[#5B6779]">Candidate Portal Visits</p>
              <p className="mt-0.5 text-xl font-semibold text-[#14233B] tabular-nums">
                <CountUpNumber value={data?.candidate_visits ?? 0} />
              </p>
            </div>
          </div>
          <div data-dash="kpi" className="rounded-xl border border-[#E2E7EF] bg-white px-5 py-4 flex items-center gap-3.5 transition-transform duration-150 md:hover:-translate-y-0.5 motion-reduce:transition-none">
            <ShieldCheck className="h-5 w-5 text-[#16794A] shrink-0" />
            <div>
              <p className="text-xs text-[#5B6779]">Staff Portal Visits</p>
              <p className="mt-0.5 text-xl font-semibold text-[#14233B] tabular-nums">
                <CountUpNumber value={data?.staff_visits ?? 0} />
              </p>
            </div>
          </div>
        </div>

        {/* Charts */}
        <div className="grid gap-6 lg:grid-cols-12">
          <div data-dash="card" className="lg:col-span-7">
          <Card className="h-full">
            <CardHeader>
              <h3 className="text-base font-semibold text-[#14233B]">
                Daily Visits &amp; Unique Devices
              </h3>
            </CardHeader>
            <CardBody>
              {analyticsQuery.isLoading ? (
                <p className="text-sm text-[#5B6779]">Loading analytics...</p>
              ) : data && data.daily.length > 0 ? (
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={data.daily}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E7EF" />
                      <XAxis dataKey="date" tick={{ fontSize: 11, fill: "#64748B" }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#64748B" }} />
                      <Tooltip />
                      <Area
                        type="monotone"
                        dataKey="visits"
                        name="Total Visits"
                        stroke="#1877F2"
                        fill="#1877F2"
                        fillOpacity={0.15}
                      />
                      <Area
                        type="monotone"
                        dataKey="unique_visitors"
                        name="Unique Visitors"
                        stroke="#14B8A6"
                        fill="#14B8A6"
                        fillOpacity={0.15}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <p className="text-sm text-[#5B6779]">No visitor data recorded yet.</p>
              )}
            </CardBody>
          </Card>
          </div>

          <div data-dash="card" className="lg:col-span-5">
          <Card className="h-full">
            <CardHeader>
              <h3 className="text-base font-semibold text-[#14233B]">Top Visited Routes</h3>
            </CardHeader>
            <CardBody>
              {data && data.top_paths.length > 0 ? (
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.top_paths} layout="vertical" margin={{ left: 20 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E7EF" />
                      <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                      <YAxis
                        type="category"
                        dataKey="path"
                        width={130}
                        tick={{ fontSize: 11, fill: "#14233B" }}
                      />
                      <Tooltip />
                      <Bar dataKey="visits" name="Visits" fill="#1877F2" radius={[0, 6, 6, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <p className="text-sm text-[#5B6779]">No route data recorded yet.</p>
              )}
            </CardBody>
          </Card>
          </div>
        </div>
      </div>
    </OperationsLayout>
  );
}
