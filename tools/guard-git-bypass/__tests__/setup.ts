import { factory_testRoot } from "./fixtures";

const root = factory_testRoot("guard-git-bypass-tool-tests");
process.env.REGISTRY_TEST_TMPDIR = root;
process.env.TMPDIR = root;
