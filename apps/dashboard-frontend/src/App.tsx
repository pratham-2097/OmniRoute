import { Logs } from "./pages/Logs";
import { Settings } from "./pages/Settings";
import { Providers } from "./pages/Providers";
import { Admin } from "./pages/Admin";
import { Usage } from "./pages/Usage";
import "./index.css";
import { RequireAuth } from "./components/RequireAuth";
import { BrowserRouter, Routes, Route } from "react-router";
import { Signin } from "./pages/Signin";
import { Signup } from "./pages/Signup";
import { Dashboard } from "./pages/Dashboard";
import { Credits } from "./pages/Credits";
import { ApiKeys } from "./pages/ApiKeys";
import { Landing } from "./pages/Landing";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ElysiaClientContextProvider } from "./providers/Eden";
import { client } from "./providers/Eden";

const queryClient = new QueryClient();

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ElysiaClientContextProvider value={client}>
        <BrowserRouter>
          <Routes>
            <Route path={"/"} element={<Landing />} />
            <Route path={"/signup"} element={<Signup />} />
            <Route path={"/signin"} element={<Signin />} />
            <Route element={<RequireAuth />}>
              <Route path="/admin/catalog" element={<Admin />} />
              <Route path="/providers" element={<Providers />} />
              <Route path="/settings" element={<Settings />} />
              <Route path="/logs" element={<Logs />} />
              <Route path="/usage" element={<Usage />} />
              <Route path={"/dashboard"} element={<Dashboard />} />
              <Route path={"/credits"} element={<Credits />} />
              <Route path={"/api-keys"} element={<ApiKeys />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </ElysiaClientContextProvider>
    </QueryClientProvider>
  );
}

export default App;
