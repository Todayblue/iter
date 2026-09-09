import { type RouteConfig, index, route } from "@react-router/dev/routes";

export default [
  index("routes/home.tsx"),
  route("learn", "routes/learn.tsx"),
  route("practice", "routes/practice.tsx"),
  route("settings", "routes/settings.tsx"),
] satisfies RouteConfig;
