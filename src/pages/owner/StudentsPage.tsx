import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Ban, CheckCircle2, Clock, Laptop, LogOut, MapPin, Search, ShieldCheck } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { callEdgeFunction } from '../../lib/edgeFunctions';

interface StudentRow {
  user_id: string;
  student_code: string | null;
  email: string;
  name: string;
  batch_id: string;
  status: 'active' | 'pending' | 'banned' | 'suspended';
  ban_reason: string | null;
  suspended_until: string | null;
  last_login_at: string | null;
  batches?: { name: string } | null;
}

interface DeviceRow {
  id: string;
  user_id: string;
  device_label: string;
  last_seen_at: string;
  is_revoked: boolean;
}

interface LocationRow {
  id: string;
  student_id: string;
  lat_rounded: number;
  lng_rounded: number;
  city: string | null;
  state: string | null;
  recorded_at: string;
}

interface BatchOption {
  id: string;
  name: string;
}

export const StudentsPage: React.FC = () => {
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [locations, setLocations] = useState<Map<string, LocationRow>>(new Map());
  const [devicesByUser, setDevicesByUser] = useState<Map<string, DeviceRow[]>>(new Map());
  const [expandedUserId, setExpandedUserId] = useState<string | null>(null);
  const [batches, setBatches] = useState<BatchOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [batchFilter, setBatchFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');

  // Action modal state
  const [actionTarget, setActionTarget] = useState<{
    student: StudentRow;
    mode: 'ban' | 'suspend';
  } | null>(null);
  const [reasonInput, setReasonInput] = useState('');
  const [suspendDate, setSuspendDate] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);

  const loadData = useCallback(async () => {
    if (!supabase) return;
    setLoading(true);
    setErrorMsg(null);

    const [studRes, locRes, batchRes, devRes] = await Promise.all([
      supabase
        .from('students')
        .select('user_id, student_code, email, name, batch_id, status, ban_reason, suspended_until, last_login_at, batches:batches!students_batch_id_fkey(name)')
        .order('created_at', { ascending: false }),
      supabase
        .from('student_locations')
        .select('id, student_id, lat_rounded, lng_rounded, city, state, recorded_at')
        .order('recorded_at', { ascending: false }),
      supabase.from('batches').select('id, name').order('name'),
      supabase
        .from('user_devices')
        .select('id, user_id, device_label, last_seen_at, is_revoked')
        .order('last_seen_at', { ascending: false }),
    ]);

    const devMap = new Map<string, DeviceRow[]>();
    ((devRes.data ?? []) as DeviceRow[]).forEach((d) => {
      const list = devMap.get(d.user_id) ?? [];
      list.push(d);
      devMap.set(d.user_id, list);
    });
    setDevicesByUser(devMap);

    if (studRes.error) {
      setErrorMsg(studRes.error.message);
      setLoading(false);
      return;
    }

    const latestLocMap = new Map<string, LocationRow>();
    const toGeocode: Array<{ id: string; lat: number; lng: number }> = [];

    ((locRes.data ?? []) as LocationRow[]).forEach((loc) => {
      if (!latestLocMap.has(loc.student_id)) {
        latestLocMap.set(loc.student_id, loc);
        if (!loc.city && !loc.state && toGeocode.length < 5) {
          toGeocode.push({
            id: loc.id,
            lat: Number(loc.lat_rounded),
            lng: Number(loc.lng_rounded),
          });
        }
      }
    });

    setStudents((studRes.data ?? []) as unknown as StudentRow[]);
    setLocations(latestLocMap);
    setBatches((batchRes.data ?? []) as BatchOption[]);
    setLoading(false);

    if (toGeocode.length > 0) {
      const geoRes = await callEdgeFunction<{
        resolved?: Array<{ id: string; city: string | null; state: string | null }>;
      }>('reverse-geocode', { items: toGeocode }, { requireAuth: true });

      if (geoRes.ok && geoRes.data?.resolved) {
        setLocations((prev) => {
          const next = new Map(prev);
          geoRes.data!.resolved!.forEach((r) => {
            for (const [sid, loc] of next.entries()) {
              if (loc.id === r.id) {
                next.set(sid, { ...loc, city: r.city, state: r.state });
              }
            }
          });
          return next;
        });
      }
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((s) => {
      if (batchFilter !== 'ALL' && s.batch_id !== batchFilter) return false;
      if (statusFilter !== 'ALL' && s.status !== statusFilter) return false;
      if (
        q &&
        !s.name.toLowerCase().includes(q) &&
        !s.email.toLowerCase().includes(q) &&
        !(s.student_code ?? '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [students, search, batchFilter, statusFilter]);

  // Initialize and update Leaflet map
  useEffect(() => {
    if (!mapContainerRef.current) return;

    if (!mapInstanceRef.current) {
      const map = L.map(mapContainerRef.current).setView([22.97, 78.65], 4);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 12,
      }).addTo(map);
      markersLayerRef.current = L.layerGroup().addTo(map);
      mapInstanceRef.current = map;
    }

    const layer = markersLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    filtered.forEach((s) => {
      const loc = locations.get(s.user_id);
      if (!loc) return;
      const lat = Number(loc.lat_rounded);
      const lng = Number(loc.lng_rounded);
      const place = [loc.city, loc.state].filter(Boolean).join(', ') || `${lat}, ${lng}`;
      L.circleMarker([lat, lng], {
        radius: 7,
        color: '#C9A15B',
        fillColor: '#C9A15B',
        fillOpacity: 0.75,
        weight: 2,
      })
        .bindPopup(
          `<strong>${s.name}</strong><br/>${s.batches?.name ?? ''}<br/>Approx: ${place}`
        )
        .addTo(layer);
    });
  }, [filtered, locations]);

  useEffect(() => {
    return () => {
      mapInstanceRef.current?.remove();
      mapInstanceRef.current = null;
    };
  }, []);

  const handleQuickAction = async (
    student: StudentRow,
    action: 'approve' | 'unban'
  ) => {
    setErrorMsg(null);
    setBusyId(student.user_id);
    const res = await callEdgeFunction(
      'manage-student-status',
      { action, studentId: student.user_id },
      { requireAuth: true }
    );
    if (!res.ok) {
      setErrorMsg(res.error ?? 'Action failed.');
    } else {
      await loadData();
    }
    setBusyId(null);
  };

  const handleReassignBatch = async (student: StudentRow, newBatchId: string) => {
    if (!supabase || newBatchId === student.batch_id) return;
    setErrorMsg(null);
    setBusyId(student.user_id);
    const { error } = await supabase
      .from('students')
      .update({ batch_id: newBatchId })
      .eq('user_id', student.user_id);
    if (error) {
      setErrorMsg(error.message);
      setBusyId(null);
      return;
    }
    await supabase
      .from('student_batches')
      .upsert({ student_id: student.user_id, batch_id: newBatchId });
    await loadData();
    setBusyId(null);
  };

  const handleRevokeDevice = async (userId: string, deviceRowId: string) => {
    setErrorMsg(null);
    setBusyId(userId);
    const res = await callEdgeFunction(
      'manage-devices',
      { action: 'revoke', targetDeviceRowId: deviceRowId },
      { requireAuth: true }
    );
    if (!res.ok) {
      setErrorMsg(res.error ?? 'Failed to revoke device.');
    } else {
      await loadData();
    }
    setBusyId(null);
  };

  const handleRevokeAllDevices = async (userId: string) => {
    setErrorMsg(null);
    setBusyId(userId);
    const res = await callEdgeFunction(
      'manage-devices',
      { action: 'revoke', revokeAllForUserId: userId },
      { requireAuth: true }
    );
    if (!res.ok) {
      setErrorMsg(res.error ?? 'Failed to revoke all sessions.');
    } else {
      await loadData();
    }
    setBusyId(null);
  };

  const handleModalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionTarget) return;
    setErrorMsg(null);
    setBusyId(actionTarget.student.user_id);

    const payload: Record<string, unknown> = {
      action: actionTarget.mode,
      studentId: actionTarget.student.user_id,
      reason: reasonInput.trim(),
    };

    if (actionTarget.mode === 'suspend') {
      payload.suspendedUntil = new Date(suspendDate).toISOString();
    }

    const res = await callEdgeFunction('manage-student-status', payload, {
      requireAuth: true,
    });

    if (!res.ok) {
      setErrorMsg(res.error ?? 'Failed to update student status.');
    } else {
      setActionTarget(null);
      setReasonInput('');
      setSuspendDate('');
      await loadData();
    }
    setBusyId(null);
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="tva-label text-tva-accent">Owner Only</p>
        <h1 className="mt-1 font-display text-2xl font-bold uppercase tracking-wide sm:text-3xl">
          Students &amp; Approximate Map
        </h1>
        <div className="mt-2 h-0.5 w-16 bg-tva-accent" aria-hidden="true" />
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-red-400/40 bg-red-950/30 px-4 py-3 text-xs text-red-200"
        >
          {errorMsg}
        </div>
      )}

      {/* Approximate Location Map */}
      <section className="tva-glass overflow-hidden rounded-2xl p-4">
        <div className="mb-2 flex items-center justify-between">
          <p className="tva-label flex items-center gap-1.5 text-tva-accent">
            <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
            Approximate Login Locations (~1 km rounded)
          </p>
          <span className="text-[11px] text-tva-muted">OpenStreetMap · Owner-only</span>
        </div>
        <div ref={mapContainerRef} className="h-64 w-full rounded-xl" />
      </section>

      {/* Search & Filters */}
      <div className="tva-glass grid gap-3 rounded-2xl p-4 sm:grid-cols-3">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-tva-muted"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name or email…"
            className="w-full rounded-xl border border-tva-border bg-tva-panel py-2 pl-9 pr-3 text-xs text-tva-text focus:border-tva-accent focus:outline-none"
          />
        </div>

        <select
          aria-label="Filter by batch"
          value={batchFilter}
          onChange={(e) => setBatchFilter(e.target.value)}
          className="rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-xs text-tva-text"
        >
          <option value="ALL">All Batches</option>
          {batches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-xs text-tva-text"
        >
          <option value="ALL">All Statuses</option>
          <option value="active">Active</option>
          <option value="pending">Pending Approval</option>
          <option value="suspended">Suspended</option>
          <option value="banned">Banned</option>
        </select>
      </div>

      {/* Students List */}
      {loading ? (
        <p className="text-sm text-tva-muted">Loading students…</p>
      ) : filtered.length === 0 ? (
        <div className="tva-glass rounded-2xl p-6 text-center text-sm text-tva-muted">
          No students match the current filter.
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((s) => {
            const loc = locations.get(s.user_id);
            const locLabel = loc
              ? [loc.city, loc.state].filter(Boolean).join(', ') ||
                `${loc.lat_rounded}, ${loc.lng_rounded}`
              : 'No login location';
            const busy = busyId === s.user_id;

            const userDevices = devicesByUser.get(s.user_id) ?? [];
            const activeDevices = userDevices.filter((d) => !d.is_revoked);
            const isExpanded = expandedUserId === s.user_id;

            return (
              <div
                key={s.user_id}
                className="tva-glass space-y-3 rounded-2xl p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-tva-text">{s.name}</p>
                      {s.student_code && (
                        <span className="rounded-md bg-tva-panel px-2 py-0.5 font-mono text-[10px] text-tva-muted">
                          {s.student_code}
                        </span>
                      )}
                      <span className="rounded-full border border-tva-border px-2 py-0.5 text-[10px] uppercase tracking-wider text-tva-accent">
                        {s.batches?.name ?? 'Batch'}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                          s.status === 'active'
                            ? 'bg-emerald-950/60 text-emerald-300'
                            : s.status === 'pending'
                            ? 'bg-amber-950/60 text-amber-300'
                            : 'bg-red-950/60 text-red-300'
                        }`}
                      >
                        {s.status}
                      </span>
                    </div>
                    <p className="text-xs text-tva-muted">{s.email}</p>
                    <p className="text-[11px] text-tva-muted">
                      Last login:{' '}
                      {s.last_login_at ? new Date(s.last_login_at).toLocaleString() : 'Never'} ·
                      Location: {locLabel} · Active devices: {activeDevices.length}
                    </p>
                    {s.ban_reason && (
                      <p className="text-[11px] text-red-300">Note: {s.ban_reason}</p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label={`Reassign batch for ${s.name}`}
                      value={s.batch_id}
                      disabled={busy}
                      onChange={(e) => handleReassignBatch(s, e.target.value)}
                      className="rounded-xl border border-tva-border bg-tva-panel px-2.5 py-1.5 text-xs text-tva-text"
                    >
                      {batches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => setExpandedUserId(isExpanded ? null : s.user_id)}
                      className="inline-flex items-center gap-1 rounded-xl border border-tva-border px-2.5 py-1.5 text-xs text-tva-text hover:border-tva-accent"
                    >
                      <Laptop className="h-3.5 w-3.5 text-tva-accent" aria-hidden="true" />
                      <span>Devices ({activeDevices.length})</span>
                    </button>
                    {s.status === 'pending' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleQuickAction(s, 'approve')}
                        className="inline-flex items-center gap-1 rounded-xl bg-tva-accent px-3 py-1.5 text-xs font-semibold text-tva-accent-contrast"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Approve</span>
                      </button>
                    )}
                    {(s.status === 'banned' || s.status === 'suspended') && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleQuickAction(s, 'unban')}
                        className="inline-flex items-center gap-1 rounded-xl bg-tva-accent px-3 py-1.5 text-xs font-semibold text-tva-accent-contrast"
                      >
                        <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Restore Active</span>
                      </button>
                    )}
                    {s.status !== 'suspended' && s.status !== 'banned' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setActionTarget({ student: s, mode: 'suspend' });
                          setReasonInput('');
                          setSuspendDate('');
                        }}
                        className="inline-flex items-center gap-1 rounded-xl border border-tva-border px-3 py-1.5 text-xs font-medium text-tva-text hover:border-tva-accent"
                      >
                        <Clock className="h-3.5 w-3.5 text-tva-accent" aria-hidden="true" />
                        <span>Suspend</span>
                      </button>
                    )}
                    {s.status !== 'banned' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setActionTarget({ student: s, mode: 'ban' });
                          setReasonInput('');
                        }}
                        className="inline-flex items-center gap-1 rounded-xl border border-red-400/40 px-3 py-1.5 text-xs font-medium text-red-300 hover:bg-red-950/40"
                      >
                        <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Ban</span>
                      </button>
                    )}
                  </div>
                </div>

                {isExpanded && (
                  <div className="space-y-2 border-t border-tva-border/60 pt-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="tva-label text-tva-accent">Registered Devices &amp; Sessions</p>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleRevokeAllDevices(s.user_id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-400/40 px-2.5 py-1 text-[11px] text-red-300 hover:bg-red-950/40"
                      >
                        <LogOut className="h-3 w-3" aria-hidden="true" />
                        <span>Revoke All Sessions</span>
                      </button>
                    </div>
                    {userDevices.length === 0 ? (
                      <p className="text-[11px] text-tva-muted">No devices recorded yet.</p>
                    ) : (
                      <div className="space-y-1.5">
                        {userDevices.map((d) => (
                          <div
                            key={d.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-tva-border bg-tva-panel/60 px-3 py-2"
                          >
                            <div>
                              <p className="font-medium text-tva-text">
                                {d.device_label}{' '}
                                {d.is_revoked && (
                                  <span className="ml-1 rounded bg-red-950/60 px-1.5 py-0.5 text-[10px] text-red-300">
                                    Revoked
                                  </span>
                                )}
                              </p>
                              <p className="text-[11px] text-tva-muted">
                                Last seen: {new Date(d.last_seen_at).toLocaleString()}
                              </p>
                            </div>
                            {!d.is_revoked && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleRevokeDevice(s.user_id, d.id)}
                                className="rounded-lg border border-red-400/40 px-2.5 py-1 text-[11px] text-red-300 hover:bg-red-950/40"
                              >
                                Revoke Device
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Ban / Suspend Modal */}
      {actionTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handleModalSubmit}
            className="tva-glass w-full max-w-md space-y-4 rounded-2xl p-6"
          >
            <h2 className="font-display text-lg font-bold capitalize">
              {actionTarget.mode} {actionTarget.student.name}
            </h2>

            {actionTarget.mode === 'suspend' && (
              <div>
                <label className="tva-label mb-1 block text-tva-muted">Suspend Until</label>
                <input
                  type="datetime-local"
                  required
                  value={suspendDate}
                  onChange={(e) => setSuspendDate(e.target.value)}
                  className="w-full rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-xs text-tva-text"
                />
              </div>
            )}

            <div>
              <label className="tva-label mb-1 block text-tva-muted">Reason</label>
              <input
                type="text"
                required
                value={reasonInput}
                onChange={(e) => setReasonInput(e.target.value)}
                placeholder="Reason shown to student…"
                className="w-full rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-xs text-tva-text"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setActionTarget(null)}
                className="rounded-xl border border-tva-border px-4 py-2 text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={Boolean(busyId)}
                className="rounded-xl bg-tva-accent px-4 py-2 text-xs font-semibold text-tva-accent-contrast"
              >
                Confirm {actionTarget.mode}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
