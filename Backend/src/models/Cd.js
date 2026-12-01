import mongoose from "mongoose";
import { createCdqaSchema } from "./Cdqa.js";

export default mongoose.model(
  "Cd",
  createCdqaSchema({ requireCallVerified: false }),
);
