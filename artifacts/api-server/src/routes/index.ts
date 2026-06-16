import { Router, type IRouter } from "express";
import healthRouter from "./health";
import mentorsRouter from "./mentors";
import documentsRouter from "./documents";
import conversationsRouter from "./conversations";
import meRouter from "./me";
import foldersRouter from "./folders";
import folderAssignmentsRouter from "./folderAssignments";

const router: IRouter = Router();

router.use(healthRouter);
router.use(meRouter);
router.use(mentorsRouter);
router.use(documentsRouter);
router.use(conversationsRouter);
router.use(foldersRouter);
router.use(folderAssignmentsRouter);

export default router;
