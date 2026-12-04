let activeRequests = 0;
const listeners = new Set();

const notifyListeners = () => {
  listeners.forEach((listener) => listener());
};

export const subscribeToApiLoading = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const isApiLoading = () => activeRequests > 0;

export const beginApiRequest = () => {
  activeRequests += 1;
  notifyListeners();
};

export const endApiRequest = () => {
  activeRequests = Math.max(0, activeRequests - 1);
  notifyListeners();
};
