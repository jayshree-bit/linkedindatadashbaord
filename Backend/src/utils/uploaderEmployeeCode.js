const normalizeEmployeeCode = (value) => String(value ?? "").trim().toUpperCase();

export const resolveUploaderEmployeeCode = (submittedCode, user) => {
  const accountCode = String(user?.employeeCode ?? "").trim();
  if (!accountCode) {
    const error = new Error(
      "Your account does not have an Employee Code configured. Ask an administrator to add one.",
    );
    error.status = 400;
    throw error;
  }

  const uploadedCode = String(submittedCode ?? "").trim();
  if (!uploadedCode) {
    const error = new Error("Employee Code is required in the uploaded record.");
    error.status = 400;
    throw error;
  }

  if (normalizeEmployeeCode(uploadedCode) !== normalizeEmployeeCode(accountCode)) {
    const error = new Error(
      `Employee Code "${uploadedCode}" does not match your account Employee Code "${accountCode}".`,
    );
    error.status = 400;
    throw error;
  }

  return accountCode;
};
