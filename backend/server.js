require("dotenv").config();
const express = require("express");
const path = require("path");
const fs = require("fs/promises");
const crypto = require("crypto");

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_FILE = path.join(__dirname, "db.json");
const ADMIN_PIN = process.env.ADMIN_PIN || "1234";

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

const defaultCandidates = () => [
  { _id: crypto.randomUUID(), name: "Rahul Sharma", description: "Focused on student development and better facilities." },
  { _id: crypto.randomUUID(), name: "Priya Patil", description: "Working towards more events and student opportunities." },
  { _id: crypto.randomUUID(), name: "Aarav Desai", description: "Supporting innovation, teamwork and campus activities." }
];

async function saveData(data) {
  const tempFile = `${DATA_FILE}.tmp`;
  await fs.writeFile(tempFile, JSON.stringify(data, null, 2));
  await fs.rename(tempFile, DATA_FILE);
}
async function readData() {
  return JSON.parse(await fs.readFile(DATA_FILE, "utf8"));
}
async function initialiseData() {
  try {
    await fs.access(DATA_FILE);
  } catch {
    const startAt = new Date();
    await saveData({
      election: { startAt: startAt.toISOString(), endAt: new Date(startAt.getTime() + 24 * 60 * 60 * 1000).toISOString() },
      candidates: defaultCandidates(),
      voters: [],
      votes: []
    });
  }
}
function requireAdmin(req, res, next) {
  if (!req.get("x-admin-pin") || req.get("x-admin-pin") !== ADMIN_PIN) {
    return res.status(401).json({ message: "Invalid or missing admin PIN." });
  }
  next();
}
function voteResults(data) {
  return data.candidates.map(candidate => ({
    id: candidate._id,
    name: candidate.name,
    voteCount: data.votes.filter(vote => vote.candidateId === candidate._id).length
  }));
}
function electionStatus(election) {
  const now = Date.now();
  return now >= new Date(election.startAt).getTime() && now <= new Date(election.endAt).getTime();
}

app.get("/api/health", (req, res) => res.json({ status: "ok", message: "Online Voting API is running with JSON file storage." }));
app.get("/api/candidates", async (req, res, next) => {
  try { const data = await readData(); res.json({ candidates: data.candidates }); }
  catch (error) { next(error); }
});
app.get("/api/election", async (req, res, next) => {
  try { const data = await readData(); res.json({ election: data.election }); }
  catch (error) { next(error); }
});
app.post("/api/votes", async (req, res, next) => {
  try {
    const data = await readData();
    const voterId = String(req.body.voterId || "").trim().toLowerCase();
    const candidateId = String(req.body.candidateId || "");
    if (!voterId || voterId.length > 40) return res.status(400).json({ message: "Enter a valid voter ID (maximum 40 characters)." });
    if (!electionStatus(data.election)) return res.status(403).json({ message: "Voting is not open at this time." });
    if (data.voters.includes(voterId)) return res.status(409).json({ message: "This voter ID has already been used to vote." });
    if (!data.candidates.some(candidate => candidate._id === candidateId)) return res.status(404).json({ message: "Candidate not found." });
    const vote = { _id: crypto.randomUUID(), voterId, candidateId, createdAt: new Date().toISOString() };
    data.voters.push(voterId);
    data.votes.push(vote);
    await saveData(data);
    res.status(201).json({ message: "Your vote has been recorded.", voteId: vote._id });
  } catch (error) { next(error); }
});
app.get("/api/results", async (req, res, next) => {
  try {
    const data = await readData();
    if (Date.now() <= new Date(data.election.endAt).getTime()) return res.status(403).json({ message: "Final results will be available after the voting period ends." });
    const results = voteResults(data).sort((a, b) => b.voteCount - a.voteCount || a.name.localeCompare(b.name));
    res.json({ results, totalVotes: data.votes.length });
  } catch (error) { next(error); }
});
app.post("/api/admin/login", requireAdmin, (req, res) => res.json({ message: "Admin PIN accepted." }));
app.get("/api/admin/dashboard", requireAdmin, async (req, res, next) => {
  try {
    const data = await readData();
    const candidates = voteResults(data);
    res.json({ election: data.election, candidateCount: candidates.length, totalVotes: data.votes.length,
      candidates: candidates.map(item => ({ ...item, _id: item.id })) });
  } catch (error) { next(error); }
});
app.get("/api/admin/results", requireAdmin, async (req, res, next) => {
  try { const data = await readData(); res.json({ results: voteResults(data), totalVotes: data.votes.length }); }
  catch (error) { next(error); }
});
app.post("/api/admin/candidates", requireAdmin, async (req, res, next) => {
  try {
    const name = String(req.body.name || "").trim();
    const description = String(req.body.description || "").trim();
    if (!name || !description) return res.status(400).json({ message: "Name and description are required." });
    if (name.length > 60 || description.length > 180) return res.status(400).json({ message: "Candidate details are too long." });
    const data = await readData();
    const candidate = { _id: crypto.randomUUID(), name, description };
    data.candidates.push(candidate);
    await saveData(data);
    res.status(201).json({ message: "Candidate added.", candidate });
  } catch (error) { next(error); }
});
app.delete("/api/admin/candidates/:id", requireAdmin, async (req, res, next) => {
  try {
    const data = await readData();
    if (data.votes.some(vote => vote.candidateId === req.params.id)) return res.status(409).json({ message: "Cannot delete a candidate who has received votes." });
    const before = data.candidates.length;
    data.candidates = data.candidates.filter(candidate => candidate._id !== req.params.id);
    if (data.candidates.length === before) return res.status(404).json({ message: "Candidate not found." });
    await saveData(data);
    res.json({ message: "Candidate deleted." });
  } catch (error) { next(error); }
});
app.put("/api/admin/election", requireAdmin, async (req, res, next) => {
  try {
    const startAt = new Date(req.body.startAt);
    const endAt = new Date(req.body.endAt);
    if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime()) || endAt <= startAt) return res.status(400).json({ message: "Enter valid dates. End date must be later than start date." });
    const data = await readData();
    if (data.votes.length && startAt.getTime() !== new Date(data.election.startAt).getTime()) return res.status(409).json({ message: "The start date cannot be changed after votes have been cast." });
    data.election = { startAt: startAt.toISOString(), endAt: endAt.toISOString() };
    await saveData(data);
    res.json({ message: "Voting period updated.", election: data.election });
  } catch (error) { next(error); }
});
app.post("/api/admin/reset", requireAdmin, async (req, res, next) => {
  try {
    const now = new Date();
    const data = { election: { startAt: now.toISOString(), endAt: new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString() }, candidates: defaultCandidates(), voters: [], votes: [] };
    await saveData(data);
    res.json({ message: "Demo election has been reset.", election: data.election });
  } catch (error) { next(error); }
});

app.use(express.static(path.join(__dirname, "..")));
app.get("*", (req, res) => res.sendFile(path.join(__dirname, "..", "index.html")));
app.use((error, req, res, next) => {
  console.error(error);
  res.status(500).json({ message: "Server error. Check the backend terminal." });
});

initialiseData().then(() => {
  app.listen(PORT, () => console.log(`Online Voting App running at http://localhost:${PORT}`));
}).catch(error => {
  console.error("Backend could not start:", error.message);
  process.exit(1);
});
