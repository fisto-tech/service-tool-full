const ServiceCall = require('../models/serviceCall.model');
const EscalationFlow = require('../models/escalationFlow.model');

exports.getPendingAssignments = async (req, res) => {
  try {
    // Return calls that have unassigned products
    const calls = await ServiceCall.find({ "products._assigned": false });
    res.json(calls);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.assignServiceCall = async (req, res) => {
  try {
    const { callId, productIndices, engineerId, engineerName, department, resHours, resMins } = req.body;
    
    const call = await ServiceCall.findById(callId);
    if (!call) return res.status(404).json({ message: "Call not found" });

    const now = new Date();
    const durationMs = (parseInt(resHours) || 0) * 3600000 + (parseInt(resMins) || 0) * 60000;
    const deadline = new Date(now.getTime() + durationMs);

    const historyEntry = {
      level: 0,
      department,
      engineerId,
      engineerName,
      assignedAt: now,
      deadline,
      status: "Pending"
    };

    // Update specific products
    productIndices.forEach(idx => {
      if (call.products[idx]) {
        call.products[idx]._assigned = true;
        call.products[idx]._assignedAt = now;
        call.products[idx]._assignedEngineerId = engineerId;
        call.products[idx]._assignedEngineerName = engineerName;
        call.products[idx]._currentDepartment = department;
        call.products[idx]._escalationLevel = 0;
        call.products[idx]._escalationHistory = [historyEntry];
      }
    });

    // Update call-level state
    call.status = "Assigned";
    call.currentEngineerId = engineerId;
    call.currentEngineerName = engineerName;
    call.currentDepartment = department;
    call.escalationLevel = 0;
    call.deadline = deadline;
    call.escalationHistory.push(historyEntry);

    await call.save();
    res.json(call);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.getAllCalls = async (req, res) => {
  try {
    const calls = await ServiceCall.find().sort({ createdAt: -1 });
    res.json(calls);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.createCall = async (req, res) => {
  try {
    const call = await ServiceCall.create(req.body);
    res.status(201).json(call);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};
