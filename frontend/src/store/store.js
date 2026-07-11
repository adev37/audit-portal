import { configureStore } from "@reduxjs/toolkit";
import { auditApi } from "./api/auditApi";

export const store = configureStore({
  reducer: {
    [auditApi.reducerPath]: auditApi.reducer
  },
  middleware: (getDefaultMiddleware) => getDefaultMiddleware().concat(auditApi.middleware)
});
