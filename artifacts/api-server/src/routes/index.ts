import { Router } from "express";
import healthRouter from "./health";
import publicRouter from "./public";
import adminRouter from "./admin";
import importsRouter from "./imports";
import { publicRateLimitResetHandler } from "../lib/public-rate-limit";

const router: Router = Router();

// Health stays outside the limiter so a load balancer can always probe it.
router.use(healthRouter);

// Test-only reset for the public read limiter, absent in production. The test
// suite calls this between cases so an exhausted budget in one case does not
// throttle the cases that follow.
const rateLimitReset = publicRateLimitResetHandler();
if (rateLimitReset) {
  router.post("/__test__/public-rate-limit/reset", rateLimitReset);
}

// The public router applies the read limiter to its own routes only. Admin and
// import routes keep their own authentication and CSRF protections and must
// never share that budget.
router.use(publicRouter);
router.use(adminRouter);
router.use(importsRouter);

export default router;
