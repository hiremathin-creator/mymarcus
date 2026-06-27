import { Router, type IRouter } from "express";
import healthRouter from "./health";
import mentorsRouter from "./mentors";
import documentsRouter from "./documents";
import conversationsRouter from "./conversations";
import meRouter from "./me";
import foldersRouter from "./folders";
import folderAssignmentsRouter from "./folderAssignments";
import peopleRouter from "./people";
import analyticsRouter from "./analytics";
import usageRouter from "./usage";
import adminRouter from "./admin";

const router: IRouter = Router();

router.use(healthRouter);
router.use(meRouter);
router.use(mentorsRouter);
router.use(documentsRouter);
router.use(conversationsRouter);
router.use(foldersRouter);
router.use(folderAssignmentsRouter);
router.use(peopleRouter);
router.use(analyticsRouter);
router.use(usageRouter);
router.use(adminRouter);

export default router;
