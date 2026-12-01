import ExcelJS from "exceljs";
import mongoose from "mongoose";
import * as productivity from "../services/productivity.service.js";
import { hasPermission } from "../utils/permissions.js";
import { isManagerOrAdmin } from "../utils/recordAccess.js";

const hasTeamAccess = (user) =>
  isManagerOrAdmin(user) && hasPermission(user, "productivity", "team");

const withErrorHandling = (handler) => async (req, res, next) => {
  try {
    await handler(req, res);
  } catch (error) {
    if (error.code === 11000) error.status = 409;
    next(error);
  }
};

const readMonthYear = (req) => {
  const parts = productivity.getIstParts(new Date());
  const month = Number(req.query.month ?? parts.month);
  const year = Number(req.query.year ?? parts.year);
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    const error = new Error("Month must be a number from 1 to 12.");
    error.status = 400;
    throw error;
  }
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    const error = new Error("Year must be between 2000 and 2100.");
    error.status = 400;
    throw error;
  }
  return { month, year };
};

const visibleUsers = async (req, employeeId) => {
  if (!hasTeamAccess(req.user)) {
    return [req.user];
  }
  if (employeeId) {
    if (!mongoose.isValidObjectId(employeeId)) {
      const error = new Error("Employee ID is invalid.");
      error.status = 400;
      throw error;
    }
    const users = await productivity.listProductivityUsers();
    const selected = users.find((user) => String(user._id) === employeeId);
    if (!selected) {
      const error = new Error("Employee not found.");
      error.status = 404;
      throw error;
    }
    return [selected];
  }
  return productivity.listProductivityUsers();
};

const validateTargetInput = (body, { requireEmployee = true } = {}) => {
  const integer = (field, minimum, maximum = Number.MAX_SAFE_INTEGER) => {
    const value = Number(body[field]);
    if (!Number.isInteger(value) || value < minimum || value > maximum) {
      const error = new Error(`${field} must be a whole number between ${minimum} and ${maximum}.`);
      error.status = 400;
      throw error;
    }
    return value;
  };
  if (
    (requireEmployee && !mongoose.isValidObjectId(body.employeeId)) ||
    (body.employeeId && !mongoose.isValidObjectId(body.employeeId))
  ) {
    const error = new Error("A valid employee is required.");
    error.status = 400;
    throw error;
  }
  return {
    ...(body.employeeId ? { employeeId: body.employeeId } : {}),
    month: integer("month", 1, 12),
    year: integer("year", 2000, 2100),
    monthlyTarget: integer("monthlyTarget", 0),
    workingDaysExceptPaidLeaves: integer("workingDaysExceptPaidLeaves", 0),
    companyHolidays: integer("companyHolidays", 0),
  };
};

export const overview = withErrorHandling(async (req, res) => {
  const { month, year } = readMonthYear(req);
  const users = await visibleUsers(req, req.query.employeeId);
  const result = await productivity.getMonthlyOverview({
    users,
    month,
    year,
    employeeId: users.length === 1 ? String(users[0]._id) : undefined,
  });
  res.json(result);
});

export const targets = withErrorHandling(async (req, res) => {
  const month = req.query.month ? Number(req.query.month) : undefined;
  const year = req.query.year ? Number(req.query.year) : undefined;
  if (month !== undefined && (!Number.isInteger(month) || month < 1 || month > 12)) {
    return res.status(400).json({ message: "Month must be a number from 1 to 12." });
  }
  if (year !== undefined && (!Number.isInteger(year) || year < 2000 || year > 2100)) {
    return res.status(400).json({ message: "Year must be between 2000 and 2100." });
  }
  const users = await visibleUsers(req, req.query.employeeId);
  const result = await productivity.getMonthlyTargets({ users, month, year });
  res.json(result);
});

export const employees = withErrorHandling(async (req, res) => {
  if (!hasTeamAccess(req.user)) {
    return res.status(403).json({ message: "Team employee access is restricted." });
  }
  res.json(await productivity.listProductivityUsers());
});

export const createTarget = withErrorHandling(async (req, res) => {
  const input = validateTargetInput(req.body || {});
  const existing = await productivity.findMonthlyTarget(
    input.employeeId,
    input.month,
    input.year,
  );
  if (existing) {
    return res.status(409).json({
      message: "A target already exists for this employee and month. Edit the existing target instead.",
    });
  }
  const target = await productivity.saveMonthlyTarget({
    input,
    actorId: req.user._id,
  });
  res.status(201).json(target);
});

export const createTargetsForAll = withErrorHandling(async (req, res) => {
  const input = validateTargetInput(req.body || {}, { requireEmployee: false });
  if (input.workingDaysExceptPaidLeaves - input.companyHolidays <= 0) {
    return res.status(400).json({ message: "Net working days must be greater than zero." });
  }
  const result = await productivity.saveMonthlyTargetForAllUsers({
    input,
    actorId: req.user._id,
  });
  if (result.failures.length) {
    return res.status(207).json({
      message: `Targets were applied to ${result.appliedCount} users; ${result.failures.length} failed.`,
      ...result,
    });
  }
  res.json({
    message: `The same target was applied to all ${result.appliedCount} users.`,
    ...result,
  });
});

export const updateTarget = withErrorHandling(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ message: "Target ID is invalid." });
  }
  const input = validateTargetInput(req.body || {});
  const current = await productivity.getTargetById(req.params.id);
  if (!current) return res.status(404).json({ message: "Monthly target not found." });
  if (
    String(current.employeeId) !== input.employeeId ||
    current.month !== input.month ||
    current.year !== input.year
  ) {
    return res.status(400).json({
      message: "An existing target cannot be reassigned to another employee, month, or year.",
    });
  }
  const target = await productivity.saveMonthlyTarget({
    input,
    actorId: req.user._id,
    existingTarget: current,
  });
  res.json(target);
});

export const monthlyReports = withErrorHandling(async (req, res) => {
  const { year } = readMonthYear(req);
  const users = await visibleUsers(req, req.query.employeeId);
  res.json({
    year,
    months: await productivity.getMonthlyReports({ users, year }),
  });
});

export const yearlyReports = withErrorHandling(async (req, res) => {
  const { year } = readMonthYear(req);
  const users = await visibleUsers(req, req.query.employeeId);
  const months = await productivity.getMonthlyReports({ users, year });
  res.json({
    year,
    employeeRows: users.map((user) => {
      const monthlyRows = months.map((month) =>
        month.employeeRows.find((employee) => employee.employeeId === String(user._id)),
      );
      const actual = monthlyRows.reduce((total, row) => total + (row?.actual || 0), 0);
      const monthlyTarget = monthlyRows.reduce((total, row) => total + (row?.monthlyTarget || 0), 0);
      return {
        employeeId: String(user._id),
        employeeName: user.name || user.username || user.email,
        employeeCode: user.employeeCode || "",
        department: user.department || "",
        profilePhoto: user.profilePhoto || null,
        actual: Math.round(actual * 100) / 100,
        monthlyTarget: Math.round(monthlyTarget * 100) / 100,
        achievementPercentage: monthlyTarget
          ? Math.round((actual / monthlyTarget) * 10000) / 100
          : null,
      };
    }),
    months: months.map(({ month, teamSummary }) => ({ month, ...teamSummary })),
  });
});

export const exportReport = withErrorHandling(async (req, res) => {
  const { month, year } = readMonthYear(req);
  const users = await visibleUsers(req, req.query.employeeId);
  const report = await productivity.getMonthlyOverview({
    users,
    month,
    year,
    employeeId: users.length === 1 ? String(users[0]._id) : undefined,
  });
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Productivity Reports";
  const summary = workbook.addWorksheet("Monthly Summary");
  summary.addRow([
    "Employee Name",
    "Employee Code",
    "Month",
    "Year",
    "CDQA uploads",
    "CDQA converted",
    "CD uploads",
    "CD converted",
    "ABM uploads",
    "ABM converted",
    "Monthly Target",
    "Total Converted Productivity",
    "Achievement %",
  ]);
  report.employeeRows.forEach((row) =>
    summary.addRow([
      row.employeeName,
      row.employeeCode,
      row.month,
      row.year,
      row.cdqa,
      row.cdqaConverted,
      row.cd,
      row.cdConverted,
      row.abm,
      row.abmConverted,
      row.monthlyTarget,
      row.actual,
      row.achievementPercentage,
    ]),
  );
  const daily = workbook.addWorksheet("Daily Details");
  daily.addRow([
    "Employee Name",
    "Employee Code",
    "Shift Date",
    "CDQA uploads",
    "CDQA converted",
    "CD uploads",
    "CD converted",
    "ABM uploads",
    "ABM converted",
    "Daily Target",
    "Total Converted Productivity",
    "Achievement %",
    "Status",
  ]);
  report.employeeReports.forEach((employee) =>
    employee.dailyRows.forEach((row) =>
      daily.addRow([
        employee.employeeName,
        employee.employeeCode,
        row.date,
        row.cdqa,
        row.cdqaConverted,
        row.cd,
        row.cdConverted,
        row.abm,
        row.abmConverted,
        row.dailyTarget,
        row.actual,
        row.achievementPercentage,
        row.status,
      ]),
    ),
  );
  for (const sheet of [summary, daily]) {
    sheet.views = [{ state: "frozen", ySplit: 1 }];
    sheet.getRow(1).font = { bold: true };
    sheet.columns.forEach((column) => {
      column.width = Math.min(Math.max(column.header?.length + 3 || 16, 14), 30);
    });
  }
  const notes = workbook.addWorksheet("Notes");
  notes.addRows([
    ["Productivity calculation notes"],
    ["CDQA productivity = 1 unit per uploaded record."],
    ["CD productivity = 0.4 units per uploaded record (record count / 2.5)."],
    ["ABM productivity = 0.1 units per uploaded record (record count / 10)."],
    ["Daily target = monthly target / (working days excluding paid leave - company holidays)."],
    ["Uploads are assigned to IST shifts from 6:30 PM through 3:30 AM; after-midnight uploads through 3:30 AM belong to the previous shift date."],
    ["Date-specific holiday and attendance calendars are not configured; daily status is based on target and upload activity only."],
  ]);
  notes.getColumn(1).width = 125;
  notes.getRow(1).font = { bold: true, size: 14 };
  const buffer = await workbook.xlsx.writeBuffer();
  res.setHeader(
    "Content-Type",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  );
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="Productivity_${year}_${String(month).padStart(2, "0")}.xlsx"`,
  );
  res.send(Buffer.from(buffer));
});
