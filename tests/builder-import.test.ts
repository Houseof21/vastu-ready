import { describe, expect, it } from "vitest";
import { CSV_TEMPLATES, importBuilderCsv, parseCsv } from "@/domain/builder-import";
import { matchBuilds } from "@/domain/builder";
import { emptyCriteria } from "@/domain/criteria";

describe("builder CSV import", () => {
  it("parses quoted CSV", () => {
    expect(parseCsv('a,"b, c","d ""e"""\r\n1,2,3\n')).toEqual([["a", "b, c", 'd "e"'], ["1", "2", "3"]]);
  });
  it("imports the templates cleanly", () => {
    const r = importBuilderCsv(CSV_TEMPLATES, 1000, "Your Builder CSV");
    expect(r.issues).toEqual([]);
    expect(r.counts).toEqual({ plans: 1, lots: 1, compat: 1 });
    expect(r.inventory.demo).toBe(false);
    expect(matchBuilds(emptyCriteria(), r.inventory, 1000)).toHaveLength(1);
  });
  it("reports bad rows instead of guessing", () => {
    const r = importBuilderCsv(
      {
        plans: "plan_id,builder,name,base_price,beds,baths,sqft,stories,primary_level\nP1,B,A,abc,4,3,2000,2,main\nP2,B,B,500000,4,3,2000,2,attic\nP3,B,C,500000,4,3,2000,2,\nP3,B,D,500000,4,3,2000,2,",
        lots: "lot_id,community,city,lot_number,status,frontage\nL1,C,Apex,1,available,X\nL2,C,Apex,2,open,N\nL3,C,Apex,3,sold,",
        compat: "lot_id,plan_id,buildable,installed_facing\nL3,P3,unknown,E\nL9,P3,confirmed,\nL3,P3,confirmed,S",
      },
      1,
      "x",
    );
    expect(r.counts).toEqual({ plans: 1, lots: 1, compat: 1 });
    expect(r.issues.map((i) => `${i.file}:${i.row}`)).toEqual(["plans:2", "plans:3", "plans:5", "lots:2", "lots:3", "compat:2", "compat:3"]);
    expect(r.inventory.compat[0]).toEqual({ lotId: "L3", planId: "P3", buildable: "confirmed", installedFacing: "S" });
  });
  it("flags missing columns", () => {
    const r = importBuilderCsv({ plans: "plan_id,name\nx,y", lots: "", compat: "" }, 1, "x");
    expect(r.issues[0].message).toMatch(/Missing column/);
  });
});
