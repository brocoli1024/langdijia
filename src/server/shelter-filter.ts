export const organizationFilter = {
  name: { not: "會員送養" },
  description: { not: "會員送養 / Member listing" },
  pets: { none: { listing: { isNot: null } } },
};

export const publicShelterFilter = {
  ...organizationFilter,
  disabledAt: null,
  verifiedAt: { not: null },
};
