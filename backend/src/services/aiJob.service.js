import { AiJob } from "../models/AiJob.js";

export const createAiJob = async ({ auditCategory, auditId, agentName, logs = [] }) => {
  const now = new Date();

  return AiJob.create({
    auditCategory,
    auditId,
    agentName,
    status: "Running",
    startedAt: now,
    logs: logs.length ? logs.map((message) => ({ message, createdAt: now })) : []
  });
};

export const appendAiJobLog = (job, message) =>
  AiJob.findByIdAndUpdate(
    job._id,
    {
      $push: { logs: { message, createdAt: new Date() } }
    },
    { new: true }
  );

export const completeAiJob = (job, message) =>
  AiJob.findByIdAndUpdate(
    job._id,
    {
      $set: {
        status: "Completed",
        completedAt: new Date(),
        error: ""
      },
      ...(message ? { $push: { logs: { message, createdAt: new Date() } } } : {})
    },
    { new: true }
  );

export const failAiJob = (job, error, message = "Job failed.") =>
  AiJob.findByIdAndUpdate(
    job._id,
    {
      $set: {
        status: "Failed",
        completedAt: new Date(),
        error: error?.message || String(error || "Unknown error")
      },
      $push: { logs: { message, createdAt: new Date() } }
    },
    { new: true }
  );

export const simulateCompletedAiJob = async ({ auditCategory, auditId, agentName, logs }) => {
  const now = new Date();
  const existing = await AiJob.findOne({ auditCategory, auditId, agentName }).sort({ createdAt: -1 });

  if (existing) return existing;

  return AiJob.create({
    auditCategory,
    auditId,
    agentName,
    status: "Completed",
    startedAt: now,
    completedAt: now,
    logs: logs.map((message) => ({ message, createdAt: now }))
  });
};
