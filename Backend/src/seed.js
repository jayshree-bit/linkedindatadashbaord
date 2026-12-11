import bcrypt from 'bcryptjs';
import Role from './models/Role.js';
import User from './models/User.js';
import Prospect from './models/Prospect.js';
import Company from './models/Company.js';

const P = (view, edit) => ({ view, edit });
const roles = [
  { name: 'Admin',   permissions: { dashboard: P(true, false), prospect: P(true, true),  company: P(true, true),  cdqa: P(true, true),  cd: P(true, true), qualityConsole: P(true, true), qualityManagement: { ...P(true, true), team: true }, abm: P(true, true),  productivity: { ...P(true, true), team: true }, user: P(true, true) } },
  { name: 'Manager', permissions: { dashboard: P(true, false), prospect: P(true, true),  company: P(true, true),  cdqa: P(true, true),  cd: P(true, true), qualityConsole: P(true, true), qualityManagement: { ...P(true, false), team: true }, abm: P(true, true),  productivity: { ...P(true, false), team: true }, user: P(false, false) } },
  { name: 'User',    permissions: { dashboard: P(false, false), prospect: P(true, false), company: P(true, false), cdqa: P(true, false), cd: P(true, false), qualityConsole: P(true, false), qualityManagement: { ...P(true, false), team: false }, abm: P(true, false), productivity: { ...P(true, false), team: false }, user: P(false, false) } },
  { name: 'Quality', permissions: { dashboard: P(false, false), prospect: P(false, false), company: P(false, false), cdqa: P(false, false), cd: P(false, false), qualityConsole: P(true, true), qualityManagement: { ...P(true, false), team: false }, abm: P(false, false), productivity: { ...P(false, false), team: false }, user: P(false, false) } },
];

export const seed = async () => {
  for (const r of roles) {
    // create only; later permission changes made in the UI are not overwritten
    await Role.updateOne({ name: r.name }, { $setOnInsert: r }, { upsert: true });
    await Role.updateOne(
      { name: r.name, 'permissions.dashboard': { $exists: false } },
      { $set: { 'permissions.dashboard': r.permissions.dashboard } },
    );
    await Role.updateOne(
      { name: r.name, 'permissions.productivity': { $exists: false } },
      { $set: { 'permissions.productivity': r.permissions.productivity } },
    );
    await Role.updateOne(
      { name: r.name, 'permissions.productivity.team': { $exists: false } },
      { $set: { 'permissions.productivity.team': r.permissions.productivity.team } },
    );
    await Role.updateOne(
      { name: r.name, 'permissions.qualityManagement': { $exists: false } },
      { $set: { 'permissions.qualityManagement': r.permissions.qualityManagement } },
    );
    await Role.updateOne(
      { name: r.name, 'permissions.qualityManagement.team': { $exists: false } },
      { $set: { 'permissions.qualityManagement.team': r.permissions.qualityManagement.team } },
    );
    await Role.updateOne(
      { name: r.name, 'permissions.cdqa': { $exists: false } },
      { $set: { 'permissions.cdqa': r.permissions.cdqa } },
    );
    await Role.updateOne(
      { name: r.name, 'permissions.cd': { $exists: false } },
      { $set: { 'permissions.cd': r.permissions.cd } },
    );
    await Role.updateOne(
      { name: r.name, 'permissions.abm': { $exists: false } },
      { $set: { 'permissions.abm': r.permissions.abm } },
    );
    if (r.permissions.qualityConsole) {
      await Role.updateOne(
        { name: r.name, 'permissions.qualityConsole': { $exists: false } },
        { $set: { 'permissions.qualityConsole': r.permissions.qualityConsole } },
      );
    }
    if (r.name === 'User') {
      await Role.updateOne(
        { name: r.name, 'permissions.qualityConsole.view': false },
        {
          $set: {
            'permissions.qualityConsole.view': true,
            'permissions.qualityConsole.edit': false,
          },
        },
      );
    }
  }
  const admin = await Role.findOne({ name: 'Admin' });
  const email = process.env.ADMIN_EMAIL.toLowerCase();
  if (!(await User.findOne({ email }))) {
    await User.create({ email, password: await bcrypt.hash(process.env.ADMIN_PASSWORD, 10), role: admin._id });
    console.log(`Default admin created: ${email}`);
  }
  if (!(await Prospect.countDocuments())) {
    await Prospect.insertMany([
      { employeeName: 'Asha Patil', emailAddress: 'asha@acme.com', phoneNumber: '9890000001', companyName: 'Acme' },
      { employeeName: 'Rohan Shah', emailAddress: 'rohan@globex.com', phoneNumber: '9890000002', companyName: 'Globex' },
    ]);
    await Company.insertMany([
      { name: 'Acme', industry: 'Manufacturing', website: 'acme.com', location: 'Pune' },
      { name: 'Globex', industry: 'Software', website: 'globex.com', location: 'Mumbai' },
    ]);
  }
};