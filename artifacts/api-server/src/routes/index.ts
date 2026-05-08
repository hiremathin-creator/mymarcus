import { Router, type IRouter } from "express";
import healthRouter from "./health";
import mentorsRouter from "./mentors";
import documentsRouter from "./documents";
import conversationsRouter from "./conversations";

const router: IRouter = Router();

router.use(healthRouter);
router.use(mentorsRouter);
router.use(documentsRouter);
router.use(conversationsRouter);

export default router;
