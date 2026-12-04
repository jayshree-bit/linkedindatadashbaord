import ExcelJS from "exceljs";
import { Readable } from "node:stream";
import { attendanceStatusFromCode } from "./attendance.js";

const normalizeHeader = (value) =>
  String(value ?? "")
    .replace(/^\uFEFF/, "")
    .trim()
    .toLowerCase();

const dateKey = (year, month, day) =>
  `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

export const parseAttendanceCsv = async (
  buffer,
  { users, month, year },
) => {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error("Choose a non-empty attendance CSV file.");
  }

  const workbook = new ExcelJS.Workbook();
  const worksheet = await workbook.csv.read(Readable.from([buffer]));
  const headerRow = worksheet.getRow(1);
  const headerIndexes = new Map();
  for (let column = 1; column <= headerRow.cellCount; column += 1) {
    headerIndexes.set(
      normalizeHeader(headerRow.getCell(column).value),
      column,
    );
  }

  const employeeCodeColumn = headerIndexes.get("emp code");
  if (!employeeCodeColumn) {
    throw new Error('The CSV must include an "Emp Code" column.');
  }

  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const dayColumns = new Map();
  for (const [header, column] of headerIndexes) {
    if (!/^\d{1,2}$/.test(header)) continue;
    const day = Number(header);
    if (day >= 1 && day <= daysInMonth) dayColumns.set(day, column);
  }
  for (let day = 1; day <= daysInMonth; day += 1) {
    if (!dayColumns.has(day)) {
      throw new Error(`The CSV is missing the day ${String(day).padStart(2, "0")} column.`);
    }
  }

  const usersByCode = new Map();
  for (const user of users) {
    const employeeCode = String(user.employeeCode || "").trim().toLowerCase();
    if (!employeeCode) continue;
    if (usersByCode.has(employeeCode)) {
      throw new Error(
        `Employee code "${employeeCode}" is assigned to multiple employees.`,
      );
    }
    usersByCode.set(employeeCode, user);
  }
  const importedCodes = new Set();
  const records = [];
  let ignoredEmployeeCount = 0;

  for (let rowNumber = 2; rowNumber <= worksheet.rowCount; rowNumber += 1) {
    const row = worksheet.getRow(rowNumber);
    const employeeCode = String(row.getCell(employeeCodeColumn).value ?? "")
      .trim()
      .toLowerCase();
    if (!employeeCode) continue;

    const user = usersByCode.get(employeeCode);
    if (!user) {
      ignoredEmployeeCount += 1;
      continue;
    }
    if (importedCodes.has(employeeCode)) {
      throw new Error(`Employee code "${employeeCode}" appears more than once in the CSV.`);
    }
    importedCodes.add(employeeCode);

    for (let day = 1; day <= daysInMonth; day += 1) {
      let status;
      try {
        status = attendanceStatusFromCode(
          row.getCell(dayColumns.get(day)).value,
        );
      } catch (error) {
        throw new Error(
          `${error.message} Check row ${rowNumber}, day ${String(day).padStart(2, "0")}.`,
        );
      }
      records.push({
        employeeId: user._id,
        date: dateKey(year, month, day),
        status,
      });
    }
  }

  if (!importedCodes.size) {
    throw new Error("No employee codes in the CSV match your assigned employees.");
  }

  return {
    records,
    employeeCount: importedCodes.size,
    ignoredEmployeeCount,
  };
};
