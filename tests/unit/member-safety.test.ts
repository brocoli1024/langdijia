import { expect, it } from "vitest";
import {
  basicSchema,
  formatPetsSummary,
  MAX_PETS_LENGTH,
  parsePetsSummary,
  resolveTwCity,
  resolveTwDistrict,
} from "../../src/lib/member-basic";

const basic = {
  age: "0",
  phone: "0900000000",
  city: "台北市",
  district: "大安區",
  people: "2",
  child: "1",
  elder: "1",
  homeType: "0",
  years: "0",
  pets: "無",
};

it("rejects impossible registration and profile households", () => {
  expect(basicSchema.safeParse(basic).success).toBe(false);
  expect(basicSchema.safeParse({ ...basic, people: "3" }).success).toBe(true);
  expect(
    basicSchema.safeParse({ ...basic, people: "1", child: "0" }).success,
  ).toBe(false);
});

it("validates Taiwan city-district pairs and normalizes 臺/台 variants", () => {
  expect(
    basicSchema.safeParse({ ...basic, people: "3", city: "台北" }).success,
  ).toBe(false);
  expect(
    basicSchema.safeParse({ ...basic, people: "3", district: "測試區" })
      .success,
  ).toBe(false);
  expect(
    basicSchema.safeParse({
      ...basic,
      people: "3",
      city: "台北市",
      district: "板橋區",
    }).success,
  ).toBe(false);

  const normalizedTaipei = basicSchema.safeParse({
    ...basic,
    people: "3",
    city: "臺北市",
    district: "大安區",
  });
  expect(normalizedTaipei.success).toBe(true);
  if (normalizedTaipei.success) {
    expect(normalizedTaipei.data.city).toBe("台北市");
    expect(normalizedTaipei.data.district).toBe("大安區");
  }

  const normalizedTaitung = basicSchema.safeParse({
    ...basic,
    people: "3",
    city: "臺東縣",
    district: "台東市",
  });
  expect(normalizedTaitung.success).toBe(true);
  if (normalizedTaitung.success) {
    expect(normalizedTaitung.data.city).toBe("台東縣");
    expect(normalizedTaitung.data.district).toBe("臺東市");
  }

  expect(resolveTwCity("臺中市")).toBe("台中市");
  expect(resolveTwDistrict("雲林縣", "台西鄉")).toBe("臺西鄉");
});

it("validates structured pets input, merges into readable string <=120, and restores on parse", () => {
  const withoutPets = Object.fromEntries(
    Object.entries(basic).filter(([key]) => key !== "pets"),
  );

  const noPets = basicSchema.safeParse({
    ...withoutPets,
    people: "3",
    petsHas: "no",
  });
  expect(noPets.success).toBe(true);
  if (noPets.success) {
    expect(noPets.data.pets).toBe("無");
    expect(Object.keys(noPets.data).sort()).toEqual([
      "age",
      "child",
      "city",
      "district",
      "elder",
      "homeType",
      "people",
      "pets",
      "phone",
      "years",
    ]);
  }

  expect(
    basicSchema.safeParse({
      ...withoutPets,
      people: "3",
      petsHas: "yes",
      petsCount: "0",
      petsSpecies: "dog",
      petsVaccine: "complete",
      petsNeuter: "yes",
      petsCohabitation: "good",
    }).success,
  ).toBe(false);

  expect(
    basicSchema.safeParse({
      ...withoutPets,
      people: "3",
      petsHas: "yes",
      petsCount: "2",
      petsSpecies: "",
      petsVaccine: "partial",
      petsNeuter: "unknown",
      petsCohabitation: "good",
    }).success,
  ).toBe(false);

  expect(
    basicSchema.safeParse({
      ...withoutPets,
      people: "3",
      petsHas: "yes",
      petsCount: "2",
      petsSpecies: "cat,dog",
      petsVaccine: "partial",
      petsNeuter: "na",
    }).success,
  ).toBe(false);

  const hasPets = basicSchema.safeParse({
    ...withoutPets,
    people: "3",
    petsHas: "yes",
    petsCount: "2",
    petsSpecies: "cat,dog",
    petsVaccine: "partial",
    petsNeuter: "na",
    petsCohabitation: "good",
    petsLegacy: "舊紀錄：兩隻已晶片",
  });
  expect(hasPets.success).toBe(true);
  if (hasPets.success) {
    expect(hasPets.data.pets.length).toBeLessThanOrEqual(120);
    expect(hasPets.data.pets).toBe(
      "2 隻｜狗、貓｜疫苗：部分完成｜絕育：不適用｜共處：曾與其他寵物穩定共處｜備註：舊紀錄：兩隻已晶片",
    );
    expect(parsePetsSummary(hasPets.data.pets)).toEqual({
      hasPets: "yes",
      count: "2",
      species: ["dog", "cat"],
      vaccine: "partial",
      neuter: "na",
      cohabitation: "good",
      legacyNote: "舊紀錄：兩隻已晶片",
    });
  }

  expect(parsePetsSummary("無")).toEqual({
    hasPets: "no",
    count: "",
    species: [],
    vaccine: "",
    neuter: "",
    legacyNote: "",
  });

  expect(parsePetsSummary("家裡有一隻 5 歲柴犬已施打疫苗")).toEqual({
    hasPets: "yes",
    count: "",
    species: [],
    vaccine: "",
    neuter: "",
    legacyNote: "家裡有一隻 5 歲柴犬已施打疫苗",
  });
});

it("preserves fullwidth pipes in legacy notes and rejects over-length pet summaries without slicing", () => {
  const withoutPets = Object.fromEntries(
    Object.entries(basic).filter(([key]) => key !== "pets"),
  );

  const noteWithPipe = "舊紀錄｜兩隻｜已晶片";
  const withPipe = basicSchema.safeParse({
    ...withoutPets,
    people: "3",
    petsHas: "yes",
    petsCount: "2",
    petsSpecies: "dog,cat",
    petsVaccine: "complete",
    petsNeuter: "yes",
    petsCohabitation: "adjusting",
    petsLegacy: noteWithPipe,
  });
  expect(withPipe.success).toBe(true);
  if (withPipe.success) {
    expect(withPipe.data.pets).toBe(
      `2 隻｜狗、貓｜疫苗：已完成｜絕育：已絕育｜共處：曾磨合或需分開隔離｜備註：${noteWithPipe}`,
    );
    expect(parsePetsSummary(withPipe.data.pets).legacyNote).toBe(noteWithPipe);
  }

  const baseLength = formatPetsSummary({
    count: "2",
    species: ["dog", "cat"],
    vaccine: "complete",
    neuter: "yes",
    cohabitation: "good",
    legacyNote: "a",
  }).length - 1;
  const exactRoom = MAX_PETS_LENGTH - baseLength;

  const exactNote = "備".repeat(exactRoom);
  const exactSummary = formatPetsSummary({
    count: "2",
    species: ["dog", "cat"],
    vaccine: "complete",
    neuter: "yes",
    cohabitation: "good",
    legacyNote: exactNote,
  });
  expect(exactSummary.length).toBe(MAX_PETS_LENGTH);
  expect(exactSummary.endsWith(exactNote)).toBe(true);
  expect(
    basicSchema.safeParse({
      ...withoutPets,
      people: "3",
      petsHas: "yes",
      petsCount: "2",
      petsSpecies: "dog,cat",
      petsVaccine: "complete",
      petsNeuter: "yes",
      petsCohabitation: "good",
      petsLegacy: exactNote,
    }).success,
  ).toBe(true);

  const tooLongNote = "備".repeat(exactRoom + 1);
  const overSummary = formatPetsSummary({
    count: "2",
    species: ["dog", "cat"],
    vaccine: "complete",
    neuter: "yes",
    cohabitation: "good",
    legacyNote: tooLongNote,
  });
  expect(overSummary.length).toBe(MAX_PETS_LENGTH + 1);
  expect(overSummary.endsWith(tooLongNote)).toBe(true);

  const rejected = basicSchema.safeParse({
    ...withoutPets,
    people: "3",
    petsHas: "yes",
    petsCount: "2",
    petsSpecies: "dog,cat",
    petsVaccine: "complete",
    petsNeuter: "yes",
    petsCohabitation: "good",
    petsLegacy: tooLongNote,
  });
  expect(rejected.success).toBe(false);
  if (!rejected.success) {
    expect(
      rejected.error.issues.some((issue) => issue.message === "petsLength"),
    ).toBe(true);
  }
});
