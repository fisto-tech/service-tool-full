import React, { useState, useEffect, useMemo } from "react";
import {
  Search, X, User, CheckCircle, Clock,
  ArrowRight, Activity, Shield, Package,
  Layers, ChevronDown, ChevronUp, Users,
  AlertCircle, Tag, CheckSquare,
  MapPin, Phone, Calendar, AlertTriangle,
  UserPlus, Hash, Settings, Square, ChevronLeft, ChevronRight,
  ClipboardList, Briefcase, Info
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import axios from "axios";
import { useNotification } from "../../components/NotificationContext";

// ── Constants & Helpers ────────────────────────────────────────────────────────
const SERVICE_CALLS_KEY = "service_calls_v2";
const EMPLOYEES_KEY = "employees";
const ESCALATION_KEY = "escalation_queue_v1";
const ESCALATION_FLOWS_KEY = "escalation_flows_v2";
const CUSTOMER_DB_KEY = "customer_db_grouped_v5";
const API_URL = import.meta.env.VITE_API_URL;

const lsLoad = (key, fb) => {
  try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fb; }
  catch { return fb; }
};
const lsSave = (key, v) => localStorage.setItem(key, JSON.stringify(v));

const initials = (name = "") =>
  name.split(" ").map(n => n[0]).join("").toUpperCase().slice(0, 2) || "?";

const AVATAR_COLORS = [
  "from-blue-500 to-blue-700", "from-indigo-500 to-indigo-700",
  "from-violet-500 to-violet-700", "from-sky-500 to-sky-700",
  "from-emerald-500 to-emerald-700", "from-teal-500 to-teal-700",
];
const avatarColor = (name = "") => {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
};

const buildSegmentGroups = (calls) => {
  const groups = [];
  calls.forEach(c => {
    const prods = c.products || [];
    const segMap = {};
    prods.forEach((p, idx) => {
      if (!p._assigned && !p._supportRequested) {
        const seg = p.productSegment || "—";
        if (!segMap[seg]) segMap[seg] = [];
        segMap[seg].push({ p, productIdx: idx });
      }
    });
    Object.entries(segMap).forEach(([seg, items]) => {
      groups.push({
        groupKey: `${c.id}||${seg}`,
        callId: c.id,
        callNumber: c.callNumber,
        customerName: c.customerName,
        partyCode: c.partyCode,
        contactPerson: c.contactPerson || "",
        contactNumber: c.contactNumber || "",
        location: c.location || "",
        priority: c.priority,
        dateTime: c.dateTime,
        timestamp: c.timestamp,
        segment: seg,
        customerType: c.customerType || "All",
        products: items,
      });
    });
  });
  return groups;
};

export default function ServiceCallAssignment() {
  const [groups, setGroups] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [selectedGroup, setSelectedGroup] = useState(null);
  const [selectedEngineer, setSelectedEngineer] = useState(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [engSearch, setEngSearch] = useState("");
  const [isAssigning, setIsAssigning] = useState(false);
  const [resHours, setResHours] = useState(0);
  const [resMins, setResMins] = useState(0);
  const [priorityFilter, setPriorityFilter] = useState("All");
  const [allFlows, setAllFlows] = useState({});
  const { toast } = useNotification();

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [callRes, empRes, flowRes] = await Promise.all([
          axios.get(`${API_URL}/service-calls/pending`),
          axios.get(`${API_URL}/auth/employees`),
          axios.get(`${API_URL}/master/escalation-flows`)
        ]);

        // Build groups from backend calls
        setGroups(buildSegmentGroups(callRes.data));
        setEmployees(empRes.data);
        
        const flows = {};
        flowRes.data.forEach(f => {
          flows[f.type] = f.steps;
        });
        setAllFlows(flows);
      } catch (err) {
        console.error("Fetch failed", err);
        toast("Failed to load data from server", "error");
      }
    };
    fetchData();
  }, []);

  const filteredGroups = useMemo(() => {
    const s = searchTerm.toLowerCase();
    let res = groups;
    if (priorityFilter !== "All") res = res.filter(g => g.priority === priorityFilter);
    if (!s) return res;
    return res.filter(g =>
      g.callNumber.toLowerCase().includes(s) ||
      g.customerName.toLowerCase().includes(s) ||
      g.segment.toLowerCase().includes(s) ||
      g.products.some(({ p }) => (p.productModel || p.itemCode || "").toLowerCase().includes(s))
    );
  }, [groups, searchTerm, priorityFilter]);

  const selectedFlow = useMemo(() => {
    if (!selectedGroup) return null;
    const custDb = lsLoad(CUSTOMER_DB_KEY, []);
    const custRow = custDb.find(r => r.partyCode === selectedGroup.partyCode);
    const partyType = custRow?.partyType || "Default";
    const flowKey = `${partyType}|${selectedGroup.segment}`;
    let flow = allFlows[flowKey] || allFlows[`${partyType}|Default`] || allFlows[partyType];
    return flow || [
      { dept: "Support Engineer", durationHours: 2, durationMins: 0 },
      { dept: "Service Engineer", durationHours: 4, durationMins: 0 },
      { dept: "R&D", durationHours: 8, durationMins: 0 },
    ];
  }, [selectedGroup]);

  useEffect(() => {
    if (selectedFlow?.[0]) {
      setResHours(selectedFlow[0].durationHours || 0);
      setResMins(selectedFlow[0].durationMins || 0);
    }
  }, [selectedFlow]);

  const processedEmployees = useMemo(() => {
    const queue = lsLoad(ESCALATION_KEY, []);
    const workloadMap = {};
    queue.forEach(q => {
      (q.products || []).forEach(p => {
        const assignedId = p._assignedEngineerId || q.currentEngineerId;
        if (assignedId && p.status !== "Rectified") workloadMap[assignedId] = (workloadMap[assignedId] || 0) + 1;
      });
    });
    if (!selectedGroup || !selectedFlow) return employees.map(e => ({ ...e, activeTasks: workloadMap[e.userId] || 0 }));
    const step0 = selectedFlow[0] || {};
    const l1EngIds = step0.engineerIds || [];
    return employees.map(e => {
      const activeTasks = workloadMap[e.userId] || 0;
      let isEligible = l1EngIds.length > 0 ? l1EngIds.includes(e.userId) : e.department === step0.dept;
      return { ...e, isEligible, isRecommended: isEligible && activeTasks < 3, activeTasks };
    });
  }, [selectedGroup, selectedFlow, employees]);

  const filteredEmployees = useMemo(() => {
    const s = engSearch.toLowerCase();
    return processedEmployees.filter(e => !s || e.name?.toLowerCase().includes(s) || e.department?.toLowerCase().includes(s));
  }, [processedEmployees, engSearch]);

  const handleAssign = async () => {
    if (!selectedGroup || !selectedEngineer) return;
    setIsAssigning(true);
    try {
      const payload = {
        callId: selectedGroup.callId,
        productIndices: selectedGroup.products.map(p => p.productIdx),
        engineerId: selectedEngineer.userId,
        engineerName: selectedEngineer.name,
        department: selectedEngineer.department,
        resHours,
        resMins
      };

      await axios.post(`${API_URL}/service-calls/assign`, payload);

      toast(`Assigned to ${selectedEngineer.name} successfully`);
      setGroups(prev => prev.filter(g => g.groupKey !== selectedGroup.groupKey));
      setSelectedGroup(null);
      setSelectedEngineer(null);
    } catch (err) {
      toast("Failed to assign call", "error");
    } finally {
      setIsAssigning(false);
    }
  };

  return (
    <div className="w-full h-screen flex flex-col bg-white overflow-hidden font-sans text-[0.85vw]">

      {/* ── HEADER ────────────────────────────────── */}
      <div className="px-[1.5vw] py-[0.8vw] flex items-center justify-between border-b border-gray-100">
        <div className="flex items-center gap-[0.8vw]">
          <div className="w-[2.2vw] h-[2.2vw] bg-blue-600 rounded-lg flex items-center justify-center text-white border border-blue-500">
            <Layers className="w-[1.1vw] h-[1.1vw]" />
          </div>
          <div>
            <h1 className="text-[1.2vw] font-bold text-blue-600 tracking-tight leading-none">Assignment Desk</h1>
            <p className="text-[0.72vw] text-black mt-[0.2vw] font-normal">{groups.length} pending assignments to review</p>
          </div>
        </div>

        <div className="flex items-center gap-[1vw]">
          <div className="relative">
            <Search className="absolute left-[0.7vw] top-1/2 -translate-y-1/2 w-[0.9vw] h-[0.9vw] text-blue-400" />
            <input
              type="text"
              placeholder="Search customers or calls..."
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="w-[18vw] h-[2.2vw] pl-[2vw] pr-[1vw] bg-slate-50 border border-blue-100 rounded-md outline-none focus:border-blue-400 transition-all text-black font-normal"
            />
          </div>
          <select
            value={priorityFilter}
            onChange={e => setPriorityFilter(e.target.value)}
            className="h-[2.2vw] px-[0.6vw] bg-white border border-blue-100 rounded-md outline-none focus:border-blue-400 cursor-pointer text-black font-normal"
          >
            <option value="All">All Priorities</option>
            <option value="Critical">Critical</option>
            <option value="High">High</option>
            <option value="Medium">Medium</option>
          </select>
        </div>
      </div>

      {/* ── TABLE (ServiceCall.jsx Style) ────────────────────────── */}
      <div className="flex-1 overflow-auto px-[1.5vw] py-[1vw]">
        <div className="bg-white rounded-[0.6vw] border border-blue-200 flex flex-col w-full overflow-hidden">
          <table className="w-full text-left border-collapse">
            <thead className="bg-blue-50 sticky top-0 z-10">
              <tr>
                <th className="p-[0.6vw] font-bold text-black border-b border-r border-blue-200 text-center w-[4%] text-[0.78vw]">S.No</th>
                <th className="p-[0.6vw] font-bold text-black border-b border-r border-blue-200 text-center w-[12%] text-[0.78vw]">Call Info</th>
                <th className="p-[0.6vw] font-bold text-black border-b border-r border-blue-200 w-[20%] text-[0.78vw]">Customer</th>
                <th className="p-[0.6vw] font-bold text-black border-b border-r border-blue-200 text-center w-[10%] text-[0.78vw]">Segment</th>
                <th className="p-[0.6vw] font-bold text-black border-b border-r border-blue-200 text-[0.78vw]">Product Details</th>
                <th className="p-[0.6vw] font-bold text-black border-b border-r border-blue-200 text-center w-[8%] text-[0.78vw]">Urgency</th>
                <th className="p-[0.6vw] font-bold text-black border-b border-blue-200 text-center w-[8%] text-[0.78vw]">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-blue-100">
              {filteredGroups.length === 0 ? (
                <tr><td colSpan={7} className="py-[10vh] text-center text-black italic font-normal">No records found.</td></tr>
              ) : (
                filteredGroups.map((g, idx) => {
                  const rowCount = g.products.length;
                  return g.products.map((item, pIdx) => (
                    <tr key={`${g.groupKey}-${pIdx}`} className="hover:bg-blue-50/20">
                      {pIdx === 0 && (
                        <>
                          <td rowSpan={rowCount} className="p-[0.8vw] border-r border-blue-200 text-center align-middle text-black font-normal text-[0.78vw]">
                            {idx + 1}
                          </td>
                          <td rowSpan={rowCount} className="p-[0.8vw] border-r border-blue-200 text-center align-middle">
                            <div className="font-semibold text-blue-600 text-[0.78vw] leading-tight">{g.callNumber}</div>
                            <div className="text-[0.65vw] text-black font-normal mt-[0.1vw]">
                              {new Date(g.timestamp || g.dateTime).toLocaleDateString("en-IN", { day: '2-digit', month: '2-digit', year: 'numeric' })}
                            </div>
                          </td>
                          <td rowSpan={rowCount} className="p-[0.8vw] border-r border-blue-200 align-middle">
                            <div className="font-semibold text-black text-[0.78vw] truncate max-w-[15vw]" title={g.customerName}>
                              {g.customerName}
                            </div>
                            <div className="flex items-center gap-[0.4vw] mt-[0.1vw]">
                              <span className="text-[0.6vw] text-blue-700 font-semibold bg-blue-50 px-[0.3vw] py-[0.05vw] rounded border border-blue-100">{g.partyCode}</span>
                              <span className="text-[0.65vw] text-black font-normal uppercase">{g.location}</span>
                            </div>
                          </td>
                          <td rowSpan={rowCount} className="p-[0.8vw] border-r border-blue-200 text-center align-middle">
                            <span className="inline-block bg-indigo-50 text-indigo-700 border border-indigo-200 px-[0.5vw] py-[0.15vw] rounded text-[0.68vw] font-semibold uppercase">
                              {g.segment}
                            </span>
                          </td>
                        </>
                      )}

                      <td className="p-[0.8vw] border-r border-blue-200 align-middle">
                        <div className="flex items-center justify-between">
                          <span className="text-[0.78vw] text-black font-normal">{item.p.productModel || item.p.itemCode}</span>
                          <span className="text-[0.68vw] text-blue-700 font-normal">SN: {item.p.serialNumber || "—"}</span>
                        </div>
                        {item.p.errorCode && (
                          <div className="mt-[0.2vw]">
                            <span className="bg-red-50 text-red-600 border border-red-100 px-[0.4vw] py-[0.05vw] rounded text-[0.65vw] font-normal uppercase">
                              Err: {item.p.errorCode}
                            </span>
                          </div>
                        )}
                      </td>

                      {pIdx === 0 && (
                        <>
                          <td rowSpan={rowCount} className="p-[0.8vw] border-r border-blue-200 text-center align-middle">
                            <span className={`px-[0.5vw] py-[0.15vw] rounded text-[0.68vw] font-bold border uppercase whitespace-nowrap ${g.priority === 'Critical' ? 'bg-red-600 text-white border-red-700' :
                                g.priority === 'High' ? 'bg-orange-500 text-white border-orange-600' :
                                  'bg-blue-600 text-white border-blue-700'
                              }`}>
                              {g.priority}
                            </span>
                          </td>
                          <td rowSpan={rowCount} className="p-[0.8vw] text-center align-middle">
                            <button
                              onClick={() => setSelectedGroup(g)}
                              className="cursor-pointer inline-flex items-center gap-[0.4vw] bg-blue-600 text-white px-[1vw] py-[0.45vw] rounded-md font-semibold text-[0.75vw] hover:bg-blue-700 active:scale-95 transition-all border border-blue-500"
                            >
                              Assign <ArrowRight className="w-[1vw] h-[1vw]" />
                            </button>
                          </td>
                        </>
                      )}
                    </tr>
                  ))
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ── ASSIGNMENT MODAL ───────────────────── */}
      <AnimatePresence>
        {selectedGroup && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-[2vw]">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={() => setSelectedGroup(null)} />
            <motion.div initial={{ scale: 0.98, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.98, opacity: 0 }}
              className="relative w-[70vw] max-h-[90vh] bg-white rounded-xl flex flex-col overflow-hidden border border-blue-200"
            >
              {/* Header */}
              <div className="px-[1.5vw] py-[1vw] border-b border-blue-100 flex items-center justify-between bg-blue-50/30">
                <div className="flex items-center gap-[1vw]">
                  <div className="w-[2.5vw] h-[2.5vw] bg-blue-600 rounded-lg flex items-center justify-center text-white border border-blue-500">
                    <UserPlus className="w-[1.2vw] h-[1.2vw]" />
                  </div>
                  <h2 className="text-[1.2vw] font-bold text-black">{selectedGroup.customerName}</h2>
                </div>
                <button onClick={() => setSelectedGroup(null)} className="p-[0.5vw] hover:bg-blue-50 rounded-full text-blue-400 transition-colors">
                  <X className="w-[1.2vw] h-[1.2vw]" />
                </button>
              </div>

              {/* 1. TOP SPLIT (Width Fully) - Contact Related Details */}
              <div className="p-[1.5vw] bg-slate-50 border-b border-blue-50 grid grid-cols-5 gap-[1.5vw]">
                <div className="flex flex-col gap-[0.2vw]">
                  <span className="text-[0.55vw] font-bold text-blue-600 uppercase tracking-widest flex items-center gap-[0.3vw]"><MapPin className="w-[0.7vw] h-[0.7vw]" /> Location</span>
                  <span className="text-[0.85vw] text-black font-semibold leading-tight">{selectedGroup.location}</span>
                </div>
                <div className="flex flex-col gap-[0.2vw]">
                  <span className="text-[0.55vw] font-bold text-blue-600 uppercase tracking-widest flex items-center gap-[0.3vw]"><User className="w-[0.7vw] h-[0.7vw]" /> Contact Person</span>
                  <span className="text-[0.85vw] text-black font-semibold">{selectedGroup.contactPerson || "—"}</span>
                </div>
                <div className="flex flex-col gap-[0.2vw]">
                  <span className="text-[0.55vw] font-bold text-blue-600 uppercase tracking-widest flex items-center gap-[0.3vw]"><Phone className="w-[0.7vw] h-[0.7vw]" /> Phone</span>
                  <span className="text-[0.85vw] text-black font-semibold">{selectedGroup.contactNumber || "—"}</span>
                </div>
                <div className="flex flex-col gap-[0.2vw]">
                  <span className="text-[0.55vw] font-bold text-blue-600 uppercase tracking-widest flex items-center gap-[0.3vw]"><Hash className="w-[0.7vw] h-[0.7vw]" /> Reference</span>
                  <span className="text-[0.85vw] text-black font-semibold">{selectedGroup.callNumber}</span>
                </div>
                <div className="flex flex-col gap-[0.2vw]">
                  <span className="text-[0.55vw] font-bold text-blue-600 uppercase tracking-widest flex items-center gap-[0.3vw]"><Tag className="w-[0.7vw] h-[0.7vw]" /> Segment</span>
                  <span className="text-[0.85vw] text-black font-semibold">{selectedGroup.segment}</span>
                </div>
              </div>

              {/* 2. BOTTOM SPLIT - Horizontal Left (Employees) & Right (Assignment View) */}
              <div className="flex-1 flex overflow-hidden">
                {/* Left Side: Employee List */}
                <div className="w-[45%] flex flex-col border-r border-blue-50 overflow-hidden">
                  <div className="p-[1vw] border-b border-blue-50">
                    <div className="relative">
                      <Search className="absolute left-[0.7vw] top-1/2 -translate-y-1/2 w-[0.9vw] h-[0.9vw] text-blue-400" />
                      <input type="text" placeholder="Search for available engineers..." value={engSearch} onChange={e => setEngSearch(e.target.value)} className="w-full pl-[2.2vw] pr-[1vw] py-[0.5vw] bg-white border border-blue-100 rounded-md outline-none focus:border-blue-400 text-[0.8vw] text-black font-normal" />
                    </div>
                  </div>
                  <div className="flex-1 overflow-y-auto p-[1vw] space-y-[0.6vw]">
                    {filteredEmployees.map(emp => (
                      <div key={emp.userId} onClick={() => setSelectedEngineer(emp)} 
                        className={`flex items-center gap-[0.8vw] p-[0.8vw] rounded-lg border transition-all cursor-pointer ${
                          selectedEngineer?.userId === emp.userId ? 'bg-blue-600 border-blue-700 text-white' : 'bg-white border-blue-100 hover:border-blue-300 hover:bg-blue-50/50'
                        }`}>
                        <div className={`w-[2.5vw] h-[2.5vw] rounded-lg flex items-center justify-center font-bold text-[1vw] bg-gradient-to-br ${
                          selectedEngineer?.userId === emp.userId ? 'from-white/20 to-white/5' : avatarColor(emp.name)
                        } text-white border border-white/20`}>{initials(emp.name)}</div>
                        <div className="flex-1 min-w-0">
                          <div className="font-semibold text-[0.9vw]">{emp.name}</div>
                          <div className={`text-[0.7vw] font-normal ${selectedEngineer?.userId === emp.userId ? 'text-blue-100' : 'text-blue-600'}`}>
                            {emp.department} • {emp.activeTasks} Tasks
                          </div>
                        </div>
                        {selectedEngineer?.userId === emp.userId && <CheckCircle className="w-[1.2vw] h-[1.2vw]" />}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Right Side: Assignment View */}
                <div className="flex-1 bg-blue-50/10 flex flex-col overflow-hidden">
                  {selectedEngineer ? (
                    <div className="p-[2vw] flex flex-col h-full">
                      <div className="flex-1 flex flex-col gap-[2vw]">
                        {/* Selected Engineer Card */}
                        <div className="bg-white p-[1.2vw] rounded-xl border border-blue-200 flex items-center gap-[1.2vw]">
                          <div className={`w-[2.8vw] h-[2.8vw] rounded-lg flex items-center justify-center text-[1vw] font-bold text-white bg-gradient-to-br ${avatarColor(selectedEngineer.name)} border border-blue-200 shadow-none`}>
                            {initials(selectedEngineer.name)}
                          </div>
                          <div>
                            <div className="text-[1.1vw] font-bold text-black leading-none">{selectedEngineer.name}</div>
                            <div className="text-[0.8vw] text-black font-semibold mt-[0.2vw]">{selectedEngineer.department}</div>
                            <div className="flex items-center gap-[0.4vw] mt-[0.3vw] text-[0.72vw] text-black">
                              <Activity className="w-[0.8vw] h-[0.8vw] text-green-500" /> {selectedEngineer.activeTasks} active tasks
                            </div>
                          </div>
                        </div>

                        {/* Units Review */}
                        <div className="space-y-[0.8vw]">
                          <div className="flex items-center gap-[0.5vw] text-[0.7vw] font-bold text-blue-600 uppercase tracking-widest">
                            <Package className="w-[1vw] h-[1vw]" /> Allocated Products ({selectedGroup.products.length})
                          </div>
                          <div className="space-y-[0.4vw]">
                            {selectedGroup.products.map(({ p, productIdx }) => (
                              <div key={productIdx} className="bg-white p-[0.8vw] rounded-lg border border-blue-50 flex items-center justify-between text-[0.8vw]">
                                <span className="text-black font-semibold">{p.productModel || p.itemCode}</span>
                                <span className="text-black font-normal">SN: {p.serialNumber || "—"}</span>
                              </div>
                            ))}
                          </div>
                        </div>

                        {/* Target Time Setting */}
                        <div className="space-y-[1vw]">
                          <div className="flex items-center gap-[0.5vw] text-[0.7vw] font-bold text-blue-600 uppercase tracking-widest">
                            <Clock className="w-[1vw] h-[1vw]" /> Service Delivery Target
                          </div>
                          <div className="flex items-center gap-[1.5vw]">
                            <div className="flex-1 flex flex-col gap-[0.4vw]">
                              <span className="text-[0.6vw] font-bold text-blue-600 uppercase tracking-wide">Target Hours</span>
                              <input 
                                type="number" 
                                value={resHours} 
                                onChange={e => setResHours(e.target.value)} 
                                className="w-full px-[0.8vw] py-[0.5vw] bg-white border border-blue-200 rounded-lg outline-none focus:border-blue-500 focus:ring-1 ring-blue-100 text-[1vw] font-bold text-black transition-all" 
                              />
                            </div>
                            <div className="flex-1 flex flex-col gap-[0.4vw]">
                              <span className="text-[0.6vw] font-bold text-blue-600 uppercase tracking-wide">Minutes</span>
                              <input 
                                type="number" 
                                value={resMins} 
                                onChange={e => setResMins(e.target.value)} 
                                className="w-full px-[0.8vw] py-[0.5vw] bg-white border border-blue-200 rounded-lg outline-none focus:border-blue-500 focus:ring-1 ring-blue-100 text-[1vw] font-bold text-black transition-all" 
                              />
                            </div>
                          </div>
                          <div className="flex items-center gap-[0.5vw] p-[0.8vw] bg-blue-50 rounded-lg border border-blue-100">
                            <Info className="w-[0.9vw] h-[0.9vw] text-blue-600" />
                            <span className="text-[0.7vw] text-black font-medium">Engineer will be notified of the deadline immediately.</span>
                          </div>
                        </div>
                      </div>

                      {/* Confirm Button */}
                      <button 
                        onClick={handleAssign}
                        disabled={isAssigning}
                        className="w-full py-[1.2vw] bg-blue-600 text-white rounded-xl font-bold text-[1.1vw] hover:bg-blue-700 active:scale-[0.98] transition-all flex items-center justify-center gap-[1vw] border border-blue-500"
                      >
                        {isAssigning ? "Processing Allocation..." : <>Confirm Assignment to {selectedEngineer.name.split(" ")[0]} <ArrowRight className="w-[1.2vw] h-[1.2vw]" /></>}
                      </button>
                    </div>
                  ) : (
                    <div className="flex-1 flex flex-col items-center justify-center text-center p-[2vw]">
                      <div className="w-[5vw] h-[5vw] bg-blue-50 rounded-full flex items-center justify-center mb-[1vw]">
                        <UserPlus className="w-[2.5vw] h-[2.5vw] text-blue-300" />
                      </div>
                      <div className="text-[1.2vw] font-bold text-slate-400">Select an Engineer</div>
                      <div className="text-[0.8vw] text-slate-400 mt-[0.5vw]">Choose an engineer from the left panel to proceed with the allocation.</div>
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}