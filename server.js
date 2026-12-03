import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import cookieParser from 'cookie-parser';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { rateLimit } from 'express-rate-limit';
import mongoose from 'mongoose';
import { User, Position, SwapRequest, Employment, Swap, OPEN_SWAP_STATUSES } from './models.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();

const JWT_SECRET   = process.env.JWT_SECRET   || 'pairgo_dev_secret_CHANGE_IN_PRODUCTION';
const MONGODB_URI  = process.env.MONGODB_URI  || 'mongodb://localhost:27017/pairgo';
const COOKIE       = 'pairgo_token';
const IS_PROD      = process.env.NODE_ENV === 'production';

// Never run production with the hardcoded fallback secrets
if (IS_PROD && (!process.env.JWT_SECRET || !process.env.ADMIN_PASSWORD)) {
  console.error('❌  JWT_SECRET and ADMIN_PASSWORD must be set in production.');
  process.exit(1);
}

// ── Database ──────────────────────────────────────────────────
mongoose.connect(MONGODB_URI)
  .then(() => console.log('✅  MongoDB connected'))
  .catch(err => {
    console.error('❌  MongoDB error:', err.message);
    if (IS_PROD) process.exit(1);
    console.warn('⚠️   Running without MongoDB — set MONGODB_URI to enable DB features\n');
  });

// ── Middleware ────────────────────────────────────────────────
app.use(express.json({ limit: '10mb' }));
app.use(cookieParser());

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many attempts, please try again in 15 minutes.' },
});

// ── Helpers ───────────────────────────────────────────────────
const initials = (name = '') =>
  name.trim().split(' ').slice(0, 2).map(w => (w[0] || '').toUpperCase()).join('') || '?';

function issueToken(res, userId) {
  const token = jwt.sign({ userId }, JWT_SECRET, { expiresIn: '30d' });
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: IS_PROD ? 'strict' : 'lax',
    maxAge: 30 * 24 * 60 * 60 * 1000,
    secure: IS_PROD,
  });
}

async function getUserFromRequest(req) {
  const token = req.cookies[COOKIE];
  if (!token) return null;
  try {
    const { userId } = jwt.verify(token, JWT_SECRET);
    const user = await User.findById(userId).select('-password');
    return user ? user.toJSON() : null;
  } catch {
    return null;
  }
}

async function requireAuth(req, res, next) {
  const user = await getUserFromRequest(req);
  if (!user) return res.status(401).json({ error: 'Not authenticated.' });
  req.authUser = user;
  next();
}

function requireManager(req, res, next) {
  if (req.authUser?.role !== 'manager') return res.status(403).json({ error: 'Manager access only.' });
  next();
}

// ── AUTH ──────────────────────────────────────────────────────

app.post('/api/auth/signup', authLimiter, async (req, res) => {
  const { email, password, name, role, ...profile } = req.body;

  if (!name?.trim())    return res.status(400).json({ error: 'Full name is required.' });
  if (!email?.trim())   return res.status(400).json({ error: 'Email is required.' });
  if (!password)        return res.status(400).json({ error: 'Password is required.' });
  if (!['backpacker', 'manager'].includes(role)) return res.status(400).json({ error: 'Role must be backpacker or manager.' });
  if (!/\S+@\S+\.\S+/.test(email)) return res.status(400).json({ error: 'Invalid email address.' });
  if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters.' });

  const exists = await User.findOne({ email: email.toLowerCase().trim() });
  if (exists) return res.status(400).json({ error: 'An account with that email already exists.' });

  const hash = await bcrypt.hash(password, 12);
  const user = await User.create({
    email: email.toLowerCase().trim(),
    password: hash,
    name: name.trim(),
    initials: initials(name),
    role,
    ...profile,
  });

  issueToken(res, user._id.toString());
  const safe = user.toJSON();
  delete safe.password;
  res.json({ user: safe });
});

app.post('/api/auth/login', authLimiter, async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ error: 'Email and password are required.' });

  const user = await User.findOne({ email: email.toLowerCase().trim() });

  const dummyHash = '$2b$12$invalidhashfortimingprotectiononly00000000000000000000';
  const match = user
    ? await bcrypt.compare(password, user.password)
    : await bcrypt.compare(password, dummyHash);

  if (!user || !match) return res.status(401).json({ error: 'Incorrect email or password.' });

  issueToken(res, user._id.toString());
  const safe = user.toJSON();
  delete safe.password;
  res.json({ user: safe });
});

app.get('/api/auth/me', async (req, res) => {
  const user = await getUserFromRequest(req);
  if (!user) return res.status(401).json({ error: 'Not authenticated.' });
  res.json({ user });
});

app.post('/api/auth/logout', (req, res) => {
  res.clearCookie(COOKIE, { httpOnly: true, sameSite: IS_PROD ? 'strict' : 'lax', secure: IS_PROD });
  res.json({ ok: true });
});

// ── POSITIONS ─────────────────────────────────────────────────

app.get('/api/positions', async (_, res) => {
  res.json(await Position.find().sort({ createdAt: -1 }));
});

app.post('/api/positions', requireAuth, requireManager, async (req, res) => {
  const pos = await Position.create({ ...req.body, status: 'open', managerId: req.authUser.id });
  res.json(pos);
});

app.patch('/api/positions/:id', requireAuth, requireManager, async (req, res) => {
  const pos = await Position.findById(req.params.id);
  if (!pos) return res.status(404).json({ error: 'Not found' });
  if (pos.get('managerId') !== req.authUser.id) return res.status(403).json({ error: 'Forbidden.' });

  const { managerId: _m, _id, id: _i, ...updates } = req.body;
  pos.set(updates);
  await pos.save();
  res.json(pos);
});

// ── REQUESTS ──────────────────────────────────────────────────

// Users only see requests they are part of
app.get('/api/requests', requireAuth, async (req, res) => {
  const me = req.authUser.id;
  res.json(await SwapRequest.find({ $or: [{ managerId: me }, { backpackerId: me }] }).sort({ createdAt: -1 }));
});

app.post('/api/requests', requireAuth, async (req, res) => {
  const me = req.authUser;
  // The caller is always one side of the request — never let them create it on someone else's behalf
  const sides = me.role === 'manager'
    ? { managerId: me.id, initiator: 'manager' }
    : { backpackerId: me.id, initiator: 'backpacker' };
  const r = await SwapRequest.create({ ...req.body, ...sides, status: 'pending', rating: null });
  res.json(r);
});

const REQUEST_STATUSES = ['pending', 'active', 'declined', 'completed'];

app.patch('/api/requests/:id', requireAuth, async (req, res) => {
  const r = await SwapRequest.findById(req.params.id);
  if (!r) return res.status(404).json({ error: 'Not found' });
  const me = req.authUser.id;
  if (r.managerId !== me && r.backpackerId !== me) return res.status(403).json({ error: 'Forbidden.' });

  const { status, rating } = req.body;
  if (status !== undefined) {
    if (!REQUEST_STATUSES.includes(status)) return res.status(400).json({ error: 'Invalid status.' });
    r.status = status;
  }
  if (rating !== undefined) {
    if (r.managerId !== me) return res.status(403).json({ error: 'Only the manager can rate.' });
    r.rating = rating;
  }
  await r.save();
  res.json(r);
});

// ── VENUES ────────────────────────────────────────────────────

// Public list of venues (managers) so workers can pick where they currently work
app.get('/api/venues', async (_, res) => {
  const managers = await User.find({ role: 'manager', venueName: { $nin: [null, ''] } })
    .select('name venueName city venueType address website instagram bio perks profilePhoto').sort({ venueName: 1 });
  res.json(managers.map(m => ({
    managerId: m._id.toString(), managerName: m.name,
    venueName: m.venueName, city: m.city || '', venueType: m.venueType || '',
    address: m.address || '', website: m.website || '', instagram: m.instagram || '',
    bio: m.bio || '', perks: m.perks || [], logo: m.profilePhoto || '',
  })));
});

// ── EMPLOYMENT ────────────────────────────────────────────────

const OPEN_EMPLOYMENT = ['pending', 'active'];
const WORKER_FIELDS = 'name email initials avatarColor profilePhoto currentRole nationality visaType';

// Worker: their own links. Manager: their team (with worker info attached).
app.get('/api/employment', requireAuth, async (req, res) => {
  const me = req.authUser;
  if (me.role === 'backpacker') {
    return res.json(await Employment.find({ workerId: me.id }).sort({ createdAt: -1 }));
  }
  const links = await Employment.find({ managerId: me.id }).sort({ createdAt: -1 });
  const workers = await User.find({ _id: { $in: links.map(l => l.workerId) } }).select(WORKER_FIELDS);
  const byId = Object.fromEntries(workers.map(w => [w._id.toString(), w.toJSON()]));
  res.json(links.map(l => ({ ...l.toJSON(), worker: byId[l.workerId] || null })));
});

app.post('/api/employment', requireAuth, async (req, res) => {
  const me = req.authUser;
  if (me.role !== 'backpacker') return res.status(403).json({ error: 'Only workers can link to a venue.' });

  const { managerId, role, startDate } = req.body;
  if (!managerId || !role?.trim()) return res.status(400).json({ error: 'Venue and role are required.' });
  if (!mongoose.isValidObjectId(managerId)) return res.status(400).json({ error: 'Invalid venue.' });

  const manager = await User.findOne({ _id: managerId, role: 'manager' });
  if (!manager) return res.status(404).json({ error: 'Venue not found.' });

  // One current job at a time
  const open = await Employment.findOne({ workerId: me.id, status: { $in: OPEN_EMPLOYMENT } });
  if (open) return res.status(409).json({ error: 'You already have a current job. End it or cancel the pending request first.' });

  const link = await Employment.create({
    workerId: me.id, managerId, role: role.trim(), startDate: startDate || '',
    venueName: manager.venueName || manager.name, city: manager.city || '',
  });
  res.json(link);
});

// action → { who may do it, from which status, to which status }
const EMPLOYMENT_ACTIONS = {
  confirm: { by: 'manager', from: ['pending'],         to: 'active' },
  reject:  { by: 'manager', from: ['pending'],         to: 'rejected' },
  cancel:  { by: 'worker',  from: ['pending'],         to: 'cancelled' },
  end:     { by: 'either',  from: ['active'],          to: 'ended' },
};

app.patch('/api/employment/:id', requireAuth, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: 'Not found' });
  const link = await Employment.findById(req.params.id);
  if (!link) return res.status(404).json({ error: 'Not found' });

  const me = req.authUser.id;
  const side = link.managerId === me ? 'manager' : link.workerId === me ? 'worker' : null;
  if (!side) return res.status(403).json({ error: 'Forbidden.' });

  const rule = EMPLOYMENT_ACTIONS[req.body.action];
  if (!rule) return res.status(400).json({ error: 'Invalid action.' });
  if (rule.by !== 'either' && rule.by !== side) return res.status(403).json({ error: 'You cannot do that.' });
  if (!rule.from.includes(link.status)) return res.status(409).json({ error: `Cannot ${req.body.action}: this job is ${link.status}.` });

  link.status = rule.to;
  if (rule.to === 'active') link.confirmedAt = new Date();
  if (rule.to === 'ended')  link.endedAt = new Date();
  await link.save();
  res.json(link);
});

// ── SWAPS ─────────────────────────────────────────────────────

// What another worker may see of a swap partner. Contact details only once the swap is confirmed.
const PUBLIC_WORKER_FIELDS = 'name initials avatarColor profilePhoto currentRole nationality visaType languages bio certifications workExperience videoUrl currentCity targetCity availableFrom';
const CONTACT_FIELDS = ['email', 'phone'];
const CONTACT_VISIBLE = ['confirmed', 'active', 'completed'];
const COMMITTED_SWAP = ['accepted', 'confirmed', 'active'];

const activeJobOf = (workerId) => Employment.findOne({ workerId, status: 'active' });
const swapOf = (workerId) => ({ $or: [{ 'a.workerId': workerId }, { 'b.workerId': workerId }] });

async function withPeople(swaps) {
  const ids = [...new Set(swaps.flatMap(s => [s.a.workerId, s.b.workerId]))];
  const users = await User.find({ _id: { $in: ids } }).select(`${PUBLIC_WORKER_FIELDS} ${CONTACT_FIELDS.join(' ')}`);
  const byId = Object.fromEntries(users.map(u => [u._id.toString(), u.toJSON()]));
  return swaps.map(s => {
    const json = s.toJSON();
    for (const side of ['a', 'b']) {
      const worker = { ...(byId[s[side].workerId] || { name: 'Deleted user' }) };
      if (!CONTACT_VISIBLE.includes(s.status)) CONTACT_FIELDS.forEach(f => delete worker[f]);
      json[side].worker = worker;
    }
    return json;
  });
}

// Workers who are a mirror of me: same role, working in the city I want, wanting to come to mine.
app.get('/api/swaps/matches', requireAuth, async (req, res) => {
  const me = req.authUser;
  if (me.role !== 'backpacker') return res.status(403).json({ error: 'Only workers have swap matches.' });

  const job = await activeJobOf(me.id);
  if (!job) return res.json({ eligible: false, reason: 'not_verified', matches: [] });
  if (!me.targetCity || me.targetCity === job.city) return res.json({ eligible: false, reason: 'no_target', job, matches: [] });

  const theirJobs = await Employment.find({ status: 'active', role: job.role, city: me.targetCity, workerId: { $ne: me.id } });
  const users = await User.find({
    _id: { $in: theirJobs.map(j => j.workerId) }, role: 'backpacker', lookingForSwap: true, targetCity: job.city,
  }).select(PUBLIC_WORKER_FIELDS);
  const jobByWorker = Object.fromEntries(theirJobs.map(j => [j.workerId, j]));

  const openSwaps = await Swap.find({ status: { $in: OPEN_SWAP_STATUSES }, ...swapOf(me.id) });
  const swapWith = (id) => openSwaps.find(s => s.a.workerId === id || s.b.workerId === id);

  res.json({
    eligible: true, job, targetCity: me.targetCity, lookingForSwap: !!me.lookingForSwap,
    matches: users.map(u => {
      const id = u._id.toString();
      const j = jobByWorker[id];
      const s = swapWith(id);
      return {
        worker: u.toJSON(),
        job: { role: j.role, venueName: j.venueName, city: j.city, startDate: j.startDate },
        swap: s ? { id: s.id, status: s.status } : null,
      };
    }),
  });
});

app.get('/api/swaps', requireAuth, async (req, res) => {
  const me = req.authUser;
  const query = me.role === 'manager'
    // managers only get involved once both workers agreed
    ? { $or: [{ 'a.managerId': me.id }, { 'b.managerId': me.id }], 'history.status': 'accepted' }
    : swapOf(me.id);
  res.json(await withPeople(await Swap.find(query).sort({ updatedAt: -1 })));
});

app.post('/api/swaps', requireAuth, async (req, res) => {
  const me = req.authUser;
  if (me.role !== 'backpacker') return res.status(403).json({ error: 'Only workers can propose swaps.' });

  const { workerId, startDate, message } = req.body;
  if (!mongoose.isValidObjectId(workerId) || workerId === me.id) return res.status(400).json({ error: 'Invalid worker.' });

  const [myJob, otherJob, other] = await Promise.all([
    activeJobOf(me.id), activeJobOf(workerId), User.findOne({ _id: workerId, role: 'backpacker' }),
  ]);
  if (!myJob)    return res.status(409).json({ error: 'You need a verified current job to swap.' });
  if (!other || !otherJob) return res.status(409).json({ error: 'That worker is not verified at a job.' });
  if (!other.lookingForSwap) return res.status(409).json({ error: 'That worker is not looking for a swap right now.' });
  if (otherJob.role !== myJob.role) return res.status(409).json({ error: 'You can only swap with someone in the same role.' });
  if (me.targetCity !== otherJob.city || other.targetCity !== myJob.city) {
    return res.status(409).json({ error: 'Your cities do not match for a swap.' });
  }

  const existing = await Swap.findOne({
    status: { $in: OPEN_SWAP_STATUSES },
    $or: [{ 'a.workerId': me.id, 'b.workerId': workerId }, { 'a.workerId': workerId, 'b.workerId': me.id }],
  });
  if (existing) return res.status(409).json({ error: 'You already have an open swap with this worker.' });

  const busy = await Swap.findOne({ status: { $in: COMMITTED_SWAP }, $or: [...swapOf(me.id).$or, ...swapOf(workerId).$or] });
  if (busy) return res.status(409).json({ error: 'One of you is already committed to another swap.' });

  const side = (job) => ({ workerId: job.workerId, managerId: job.managerId, employmentId: job.id, venueName: job.venueName, city: job.city });
  const swap = await Swap.create({
    a: side(myJob), b: side(otherJob), role: myJob.role,
    startDate: startDate || '', message: (message || '').slice(0, 500),
    history: [{ status: 'proposed', by: me.id }],
  });
  res.json((await withPeople([swap]))[0]);
});

// action → which participants may do it, from which statuses
const SWAP_ACTIONS = {
  accept:   { by: ['workerB'],                from: ['proposed'] },
  decline:  { by: ['workerB'],                from: ['proposed'] },
  cancel:   { by: ['workerA', 'workerB'],     from: ['proposed', 'accepted', 'confirmed'] },
  approve:  { by: ['managerA', 'managerB'],   from: ['accepted'] },
  reject:   { by: ['managerA', 'managerB'],   from: ['accepted'] },
  start:    { by: ['managerA', 'managerB'],   from: ['confirmed'] },
  complete: { by: ['managerA', 'managerB'],   from: ['active'] },
};

// Atomic status change: only applies if the swap is still in one of `from` (guards double clicks / races)
const moveSwap = (id, from, status, by, extraSet = {}) => Swap.findOneAndUpdate(
  { _id: id, status: { $in: from } },
  { $set: { status, ...extraSet }, $push: { history: { status, by, at: new Date() } } },
  { returnDocument: 'after' },
);

const jobsStillActive = async (swap) =>
  (await Employment.countDocuments({ _id: { $in: [swap.a.employmentId, swap.b.employmentId] }, status: 'active' })) === 2;

app.patch('/api/swaps/:id', requireAuth, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: 'Not found' });
  const swap = await Swap.findById(req.params.id);
  if (!swap) return res.status(404).json({ error: 'Not found' });

  const me = req.authUser.id;
  const roles = [
    swap.a.workerId === me && 'workerA', swap.b.workerId === me && 'workerB',
    swap.a.managerId === me && 'managerA', swap.b.managerId === me && 'managerB',
  ].filter(Boolean);
  if (!roles.length) return res.status(403).json({ error: 'Forbidden.' });

  const { action } = req.body;
  const rule = SWAP_ACTIONS[action];
  if (!rule) return res.status(400).json({ error: 'Invalid action.' });
  if (!rule.by.some(r => roles.includes(r))) return res.status(403).json({ error: 'You cannot do that.' });
  // the proposer withdraws a proposal; the receiver declines it
  if (action === 'cancel' && swap.status === 'proposed' && !roles.includes('workerA')) {
    return res.status(403).json({ error: 'Decline the proposal instead.' });
  }
  if (!rule.from.includes(swap.status)) return res.status(409).json({ error: `Cannot ${action}: this swap is ${swap.status}.` });

  let updated;
  switch (action) {
    case 'accept': {
      if (!(await jobsStillActive(swap))) return res.status(409).json({ error: 'One of the jobs is no longer active.' });
      const busy = await Swap.findOne({
        _id: { $ne: swap._id }, status: { $in: COMMITTED_SWAP },
        $or: [...swapOf(swap.a.workerId).$or, ...swapOf(swap.b.workerId).$or],
      });
      if (busy) return res.status(409).json({ error: 'One of you is already committed to another swap.' });
      updated = await moveSwap(swap._id, ['proposed'], 'accepted', me);
      if (updated) {
        // both workers are now committed: withdraw their other pending proposals
        await Swap.updateMany(
          { _id: { $ne: swap._id }, status: 'proposed', $or: [...swapOf(swap.a.workerId).$or, ...swapOf(swap.b.workerId).$or] },
          { $set: { status: 'cancelled' }, $push: { history: { status: 'cancelled', by: 'system', at: new Date() } } },
        );
      }
      break;
    }
    case 'approve': {
      const set = {};
      if (roles.includes('managerA')) set['a.approval'] = true;
      if (roles.includes('managerB')) set['b.approval'] = true;
      updated = await Swap.findOneAndUpdate({ _id: swap._id, status: 'accepted' }, { $set: set }, { returnDocument: 'after' });
      if (updated?.a.approval && updated?.b.approval) {
        // atomic: only the request that sees both approvals confirms it
        updated = await Swap.findOneAndUpdate(
          { _id: swap._id, status: 'accepted', 'a.approval': true, 'b.approval': true },
          { $set: { status: 'confirmed' }, $push: { history: { status: 'confirmed', by: me, at: new Date() } } },
          { returnDocument: 'after' },
        ) || await Swap.findById(swap._id);
      }
      break;
    }
    case 'reject': {
      const set = {};
      if (roles.includes('managerA')) set['a.approval'] = false;
      if (roles.includes('managerB')) set['b.approval'] = false;
      updated = await moveSwap(swap._id, ['accepted'], 'rejected', me, set);
      break;
    }
    case 'start': {
      if (!(await jobsStillActive(swap))) return res.status(409).json({ error: 'One of the jobs is no longer active.' });
      updated = await moveSwap(swap._id, ['confirmed'], 'active', me);
      if (updated) {
        // the workers trade places: old jobs end, each starts verified at the other venue
        const now = new Date();
        await Employment.updateMany({ _id: { $in: [swap.a.employmentId, swap.b.employmentId] } }, { $set: { status: 'ended', endedAt: now } });
        const month = now.toISOString().slice(0, 7);
        await Employment.create([
          { workerId: swap.a.workerId, managerId: swap.b.managerId, role: swap.role, venueName: swap.b.venueName, city: swap.b.city, startDate: month, status: 'active', confirmedAt: now },
          { workerId: swap.b.workerId, managerId: swap.a.managerId, role: swap.role, venueName: swap.a.venueName, city: swap.a.city, startDate: month, status: 'active', confirmedAt: now },
        ]);
        await User.updateOne({ _id: swap.a.workerId }, { $set: { currentCity: swap.b.city, lookingForSwap: false }, $unset: { targetCity: 1 } });
        await User.updateOne({ _id: swap.b.workerId }, { $set: { currentCity: swap.a.city, lookingForSwap: false }, $unset: { targetCity: 1 } });
      }
      break;
    }
    default: {
      const to = { decline: 'declined', cancel: 'cancelled', complete: 'completed' }[action];
      updated = await moveSwap(swap._id, rule.from, to, me);
    }
  }

  if (!updated) return res.status(409).json({ error: 'This swap changed in the meantime. Refresh and try again.' });
  res.json((await withPeople([updated]))[0]);
});

// ── BACKPACKERS ───────────────────────────────────────────────

app.get('/api/backpackers', async (_, res) => {
  const users = await User.find({ role: 'backpacker' }).select('-password');
  const verifiedIds = new Set(
    (await Employment.find({ status: 'active', workerId: { $in: users.map(u => u._id.toString()) } }).select('workerId'))
      .map(e => e.workerId)
  );
  const bps = users.map(u => {
    const obj = u.toJSON();
    return {
      ...obj,
      roles:         [obj.currentRole].filter(Boolean),
      verified:      verifiedIds.has(obj.id),
      rating:        0,
      reviewCount:   0,
      swapsCompleted:0,
      bio:           obj.bio || 'Backpacker looking for work swaps across Australia.',
      availableFrom: obj.availableFrom || '',
    };
  });
  res.json(bps);
});

// ── USERS (profile update) ────────────────────────────────────

app.patch('/api/users/:id', requireAuth, async (req, res) => {
  if (req.authUser.id !== req.params.id) return res.status(403).json({ error: 'Forbidden.' });

  const { password: _p, email: _e, role: _r, id: _id, ...updates } = req.body;
  const me = req.authUser;

  if ('name' in updates) {
    updates.name = String(updates.name || '').trim();
    if (!updates.name) return res.status(400).json({ error: 'Name is required.' });
    updates.initials = initials(updates.name);
  }

  // Venue name/city are copied onto employment links, positions, requests and swaps:
  // keep those copies in sync when a manager edits them.
  let venueSync = null;
  if (me.role === 'manager' && ('venueName' in updates || 'city' in updates || 'venueType' in updates)) {
    if ('venueName' in updates) {
      updates.venueName = String(updates.venueName || '').trim();
      if (!updates.venueName) return res.status(400).json({ error: 'Venue name is required.' });
    }
    const cityChanged = 'city' in updates && updates.city !== me.city;
    if (cityChanged) {
      if (!updates.city) return res.status(400).json({ error: 'City is required.' });
      const busy = await Swap.exists({
        $or: [{ 'a.managerId': me.id }, { 'b.managerId': me.id }],
        status: { $in: OPEN_SWAP_STATUSES },
      });
      if (busy) return res.status(409).json({ error: "You can't change your city while a job swap is in progress." });
    }
    venueSync = {
      venueName: updates.venueName ?? me.venueName,
      city:      updates.city      ?? me.city,
      venueType: updates.venueType ?? me.venueType,
    };
  }

  const user = await User.findByIdAndUpdate(req.params.id, updates, { returnDocument: 'after', runValidators: false });
  if (!user) return res.status(404).json({ error: 'User not found' });

  if (venueSync) {
    const { venueName, city, venueType } = venueSync;
    await Promise.all([
      Employment.updateMany({ managerId: me.id, status: { $in: ['pending', 'active'] } }, { $set: { venueName, city } }),
      Position.updateMany({ managerId: me.id, status: 'open' }, { $set: { venueName, city, venueType } }),
      SwapRequest.updateMany({ managerId: me.id, status: { $in: ['pending', 'active'] } }, { $set: { managerVenueName: venueName, managerVenueCity: city } }),
      // city can't change during an open swap, so only the name needs updating there
      Swap.updateMany({ 'a.managerId': me.id, status: { $in: OPEN_SWAP_STATUSES } }, { $set: { 'a.venueName': venueName } }),
      Swap.updateMany({ 'b.managerId': me.id, status: { $in: OPEN_SWAP_STATUSES } }, { $set: { 'b.venueName': venueName } }),
    ]);
  }
  const safe = user.toJSON();
  delete safe.password;
  res.json({ user: safe });
});

// ── ADMIN ─────────────────────────────────────────────────────

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'pairgo2026';
const ADMIN_COOKIE   = 'pairgo_admin';
const adminLimiter   = rateLimit({ windowMs: 15 * 60 * 1000, max: 10, legacyHeaders: false, message: { error: 'Too many attempts, please try again in 15 minutes.' } });

function requireAdmin(req, res, next) {
  const token = req.cookies[ADMIN_COOKIE];
  if (!token) return res.status(401).json({ error: 'Admin access required.' });
  try {
    jwt.verify(token, JWT_SECRET + '_admin');
    next();
  } catch {
    res.clearCookie(ADMIN_COOKIE);
    return res.status(401).json({ error: 'Admin session expired.' });
  }
}

app.post('/api/admin/login', adminLimiter, (req, res) => {
  if (req.body.password !== ADMIN_PASSWORD) return res.status(401).json({ error: 'Incorrect password.' });
  const token = jwt.sign({ admin: true }, JWT_SECRET + '_admin', { expiresIn: '24h' });
  res.cookie(ADMIN_COOKIE, token, {
    httpOnly: true,
    sameSite: IS_PROD ? 'strict' : 'lax',
    maxAge: 24 * 60 * 60 * 1000,
    secure: IS_PROD,
  });
  res.json({ ok: true });
});

app.post('/api/admin/logout', (req, res) => {
  res.clearCookie(ADMIN_COOKIE, { httpOnly: true, sameSite: IS_PROD ? 'strict' : 'lax', secure: IS_PROD });
  res.json({ ok: true });
});

app.get('/api/admin/check', requireAdmin, (_, res) => res.json({ ok: true }));

app.get('/api/admin/users', requireAdmin, async (_, res) => {
  res.json((await User.find().select('-password')).map(u => u.toJSON()));
});

app.delete('/api/admin/users/:id', requireAdmin, async (req, res) => {
  const user = await User.findByIdAndDelete(req.params.id);
  if (!user) return res.status(404).json({ error: 'User not found.' });
  await Employment.deleteMany({ $or: [{ workerId: req.params.id }, { managerId: req.params.id }] });
  const id = req.params.id;
  await Swap.updateMany(
    { status: { $in: OPEN_SWAP_STATUSES }, $or: [{ 'a.workerId': id }, { 'b.workerId': id }, { 'a.managerId': id }, { 'b.managerId': id }] },
    { $set: { status: 'cancelled' }, $push: { history: { status: 'cancelled', by: 'system', at: new Date() } } },
  );
  res.json({ ok: true });
});

app.patch('/api/admin/users/:id', requireAdmin, async (req, res) => {
  const allowed = ['role', 'name', 'email'];
  const updates = Object.fromEntries(Object.entries(req.body).filter(([k]) => allowed.includes(k)));
  const user = await User.findByIdAndUpdate(req.params.id, updates, { returnDocument: 'after' });
  if (!user) return res.status(404).json({ error: 'User not found.' });
  const safe = user.toJSON();
  delete safe.password;
  res.json({ user: safe });
});

app.get('/api/admin/stats', requireAdmin, async (_, res) => {
  const [totalUsers, backpackers, managers, positions, requests] = await Promise.all([
    User.countDocuments(),
    User.countDocuments({ role: 'backpacker' }),
    User.countDocuments({ role: 'manager' }),
    Position.countDocuments(),
    SwapRequest.countDocuments(),
  ]);
  res.json({ totalUsers, backpackers, managers, positions, requests });
});

// ── STATIC FILES (production) ─────────────────────────────────
if (IS_PROD) {
  app.use(express.static(path.join(__dirname, 'dist')));
  app.use((req, res) => res.sendFile(path.join(__dirname, 'dist', 'index.html')));
}

// ── Global error handler ──────────────────────────────────────
app.use((err, req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'Internal server error.' });
});

// ─────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
  console.log(`\n🚀  Pairgo API  →  http://localhost:${PORT}`);
  if (!process.env.JWT_SECRET) console.log(`⚠️   JWT_SECRET: using dev default — set JWT_SECRET env var in production\n`);
});
