import mongoose from 'mongoose';
const perm = { view: { type: Boolean, default: false }, edit: { type: Boolean, default: false } };
const roleSchema = new mongoose.Schema({
  name: { type: String, required: true, unique: true },   // Admin | Manager | User
  permissions: {
    dashboard: perm,
    prospect: perm,
    company: perm,
    cdqa: perm,
    cd: perm,
    qualityConsole: perm,
    qualityManagement: {
      ...perm,
      team: { type: Boolean, default: false },
    },
    abm: perm,
    productivity: {
      ...perm,
      team: { type: Boolean, default: false },
    },
    user: perm,
  },
});
export default mongoose.model('Role', roleSchema);