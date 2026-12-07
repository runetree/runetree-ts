// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {RuneSet, Rune, RuneTree} from "../../src/internal.ts";
import blankDesc from "../json/desc.only.json";
import {afterEach, beforeEach, describe, expect, test} from "vitest";
import testa from "../json/entity-test-a.json";

const emptyEnt = {
  "id": 3,
  "name": "example",
  "extendIds": [1]
};

const shellEnt = {
  "id": 3,
  "name": "example",
}

const wrongEntA = {
  "id": 0,
  "name": "Example"
};

const wrongEntB = {
  "id": 3,
  "name": "Exa&mple",
  "parents": [{}, "dfs","fds", 1]
};
const wrongEntC = {
  "id": 3,
  "name": "Example",
  "keyValues": {"tom": [1,3,4]},
};
const wrongEntD = {
  "id": 3,
  "name": "Example",
  "childIds": {},
  "extends":[3]
};


const zeroEnt = {
  "id": 0,
  "name": "sdGraphZero"
}

const goodEntA = {
  "id": 3,
  "name": "Example",
  "fields": [3]
}

const limiterRightA = {
  "id": 3,
  "name": "Example",

  "childIds": [],
};

const limiterRightB = {
  "id": 3,
  "name": "Example",
  "childIds": [],
};

const limiterRightC = {
  "id": 3,
  "name": "Example",
  minCount: 1, maxCount: 1,
  "childIds": [],
};

const limiterRightD = {
  "id": 3,
  "name": "Example",
  maxCount: 1,
  "childIds": [],
};

const limiterWrongA = {
  "id": 3,
  "name": "Example",
  "rule": "bob",
  "childIds": {},
};

const limiterWrongB = {
  "id": 3,
  "name": "Example",
  "childIds": {},
  "rule": 423,
};

const limiterWrongC = {
  "id": 3,
  "name": "Example",
  "rule": [],
  "childIds": {},
  "extendIds":[3]
};

const limiterWrongD = {
  "id": 3,
  "name": "Example",
  "limit": {"value": "req"},
  "childIds": {},
  "extendIds":[3]
};

describe("Entity Base Testing", () => {
  let hostSdj,
    sampleDesc;

  afterEach(() => {
    sampleDesc = undefined;


  })

  beforeEach(() => {

    sampleDesc = new RuneSet(blankDesc);
  })

  test("new() and error set", () => {
    expect(() =>{
      const classObj = new Rune();
    }).toThrow();
    expect(() =>{
      const classObj = new Rune({}, {});
    }).toThrow();
    expect(() =>{
      const classObj = new Rune(emptyEnt, {});
    }).toThrow();

    const entity = new Rune(emptyEnt, sampleDesc);
    expect(entity).toBeTruthy();

    const shellEntity = new Rune(shellEnt, sampleDesc);
    expect(shellEntity.fields).toEqual([0, 1]);
    expect(shellEntity[STORAGE_SNAPSHOT]()).toEqual(shellEnt);



    const sdjEntity = new Rune(goodEntA, sampleDesc);
    expect(sdjEntity).toBeTruthy();

    const sdjEntityB = new Rune(goodEntA);
    expect(sdjEntityB).toBeTruthy();

    expect(() => {
      const sdjEntityD = new Rune(zeroEnt);
    }).toThrow();

    expect(() => {
      const failCons = new Rune(wrongEntA, sampleDesc);
    }).toThrow();

    expect(() => {
      const failCons = new Rune(wrongEntB, sampleDesc);
    }).toThrow();

    expect(() => {
      const failCons = new Rune(wrongEntC, sampleDesc);
    }).toThrow();

    expect(() => {
      const failCons = new Rune(wrongEntD, sampleDesc);
    }).toThrow();
  });
});

describe("Entity Test set 1", () => {



  test("Entity good Create", () => {
    const entJD = {
      name: "basicEnt",
      id: 1,
      extendIds: [2]
    }

    let ent = new Rune(entJD)
    expect(ent).toBeTruthy();
  });
  test("Limiter Tests Alpha", () => {
    // Bad - parnent id, if present required to be 0
    const entJDA = {
      name: "basicEntA",
      id: 1,
      childKeys: "indexed",
      fields: [3],
      parentIds: [2],
    };
    // Bad - No child ids for sdIndexed
    const entJDB = {
      name: "basicEntB",
      id: 1,
      childKeys: "indexed",
      fields: [3],
      parentIds: [0],
    };
    // Valid shell entity with no custom items or relationships
    const entJDC = {
      name: "basicEntC",
      id: 1,
    };

    let ent;
    expect(() => {
      ent = new Rune(entJDA)
    }).toThrow();
    expect(() => {
      ent = new Rune(entJDB)
    }).toThrow();
    expect(() => {
      ent = new Rune(entJDC)
    }).not.toThrow();
  });
});

describe("Entity SdIndex Test 1", () => {



  test("constructs the first indexed document fixture", () => {
    let sdJ = new RuneTree(testa);

    expect(sdJ).toBeTruthy();
    expect(sdJ.getBranch("/firstTable").value.getBranchStaves()).toEqual(["rtIdx0", "rtIdx1", "rtIdx2"]);

  });
});

describe("Entity Limiter Tests", () => {
  let sampleDesc;

  afterEach(() => {
    sampleDesc = undefined;


  })

  beforeEach(() => {

    sampleDesc = new RuneSet(blankDesc);
  })

  test("Test Good Limiters", () => {
    let sdjEntity = new Rune(limiterRightA, sampleDesc);
    expect(sdjEntity).toBeTruthy();

    sdjEntity = new Rune(limiterRightB, sampleDesc);
    expect(sdjEntity).toBeTruthy();

    sdjEntity = new Rune(limiterRightC, sampleDesc);
    expect(sdjEntity).toBeTruthy();

    sdjEntity = new Rune(limiterRightD, sampleDesc);
    expect(sdjEntity).toBeTruthy();

  });
  test("Test Bad Limiters", () => {
    let ent;
    expect(() => {
      ent = new Rune(limiterWrongA, sampleDesc);
    }).toThrow();
    expect(() => {
      ent = new Rune(limiterWrongB, sampleDesc);
    }).toThrow();
    expect(() => {
      ent = new Rune(limiterWrongC, sampleDesc);
    }).toThrow();
    expect(() => {
      ent = new Rune(limiterWrongD, sampleDesc);
    }).toThrow();

  });
});

describe("Entity SdIndex Test 3", () => {



  test("constructs the indexed document fixture with independent definitions", () => {
    let sdJ = new RuneTree(testa);

    expect(sdJ).toBeTruthy();
    expect(sdJ.getBranch("/firstTable").value.getBranchStaves()).toEqual(["rtIdx0", "rtIdx1", "rtIdx2"]);

  });
});
