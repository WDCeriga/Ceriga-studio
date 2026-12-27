// Preset measurement data for different fits
export const fitMeasurements: Record<string, Record<string, Record<string, string>>> = {
  custom: {
    halfLength: { xs: '0', s: '0', m: '0', l: '0', xl: '0', xxl: '0' },
    chestWidth: { xs: '0', s: '0', m: '0', l: '0', xl: '0', xxl: '0' },
    bottomWidth: { xs: '0', s: '0', m: '0', l: '0', xl: '0', xxl: '0' },
    sleeveLength: { xs: '0', s: '0', m: '0', l: '0', xl: '0', xxl: '0' },
    armhole: { xs: '0', s: '0', m: '0', l: '0', xl: '0', xxl: '0' },
    sleeveOpening: { xs: '0', s: '0', m: '0', l: '0', xl: '0', xxl: '0' },
    neckOpening: { xs: '0', s: '0', m: '0', l: '0', xl: '0', xxl: '0' },
    neckDrop: { xs: '0', s: '0', m: '0', l: '0', xl: '0', xxl: '0' },
    shoulderWidth: { xs: '0', s: '0', m: '0', l: '0', xl: '0', xxl: '0' }
  },
  slim: {
    halfLength: { xs: '64', s: '66', m: '68', l: '70', xl: '72', xxl: '74' },
    chestWidth: { xs: '47', s: '49', m: '51', l: '54', xl: '57', xxl: '60' },
    bottomWidth: { xs: '43', s: '45', m: '47', l: '50', xl: '53', xxl: '56' },
    sleeveLength: { xs: '21', s: '22', m: '23', l: '24', xl: '25', xxl: '26' },
    armhole: { xs: '21', s: '22.5', m: '24', l: '25.5', xl: '27', xxl: '28.5' },
    sleeveOpening: { xs: '16', s: '16.5', m: '17', l: '17.5', xl: '18', xxl: '18.5' },
    neckOpening: { xs: '17.5', s: '17.5', m: '18', l: '18.5', xl: '19', xxl: '19.5' },
    neckDrop: { xs: '2', s: '2', m: '2', l: '2', xl: '2', xxl: '2' },
    shoulderWidth: { xs: '37', s: '39', m: '41', l: '43', xl: '45', xxl: '47' }
  },
  regular: {
    halfLength: { xs: '65', s: '67', m: '69', l: '71', xl: '73', xxl: '75' },
    chestWidth: { xs: '49', s: '51', m: '53', l: '56', xl: '59', xxl: '62' },
    bottomWidth: { xs: '44', s: '46', m: '48', l: '51', xl: '54', xxl: '57' },
    sleeveLength: { xs: '22', s: '23', m: '24', l: '25', xl: '26', xxl: '27' },
    armhole: { xs: '22', s: '23.5', m: '25', l: '26.5', xl: '28', xxl: '29.5' },
    sleeveOpening: { xs: '17', s: '17.5', m: '18', l: '18.5', xl: '19', xxl: '19.5' },
    neckOpening: { xs: '18', s: '18', m: '18.5', l: '19', xl: '19.5', xxl: '20' },
    neckDrop: { xs: '2', s: '2', m: '2', l: '2', xl: '2', xxl: '2' },
    shoulderWidth: { xs: '38', s: '40', m: '42', l: '44', xl: '46', xxl: '48' }
  },
  relaxed: {
    halfLength: { xs: '66', s: '68', m: '70', l: '72', xl: '74', xxl: '76' },
    chestWidth: { xs: '51', s: '53', m: '55', l: '58', xl: '61', xxl: '64' },
    bottomWidth: { xs: '46', s: '48', m: '50', l: '53', xl: '56', xxl: '59' },
    sleeveLength: { xs: '23', s: '24', m: '25', l: '26', xl: '27', xxl: '28' },
    armhole: { xs: '23', s: '24.5', m: '26', l: '27.5', xl: '29', xxl: '30.5' },
    sleeveOpening: { xs: '18', s: '18.5', m: '19', l: '19.5', xl: '20', xxl: '20.5' },
    neckOpening: { xs: '18.5', s: '18.5', m: '19', l: '19.5', xl: '20', xxl: '20.5' },
    neckDrop: { xs: '2', s: '2', m: '2', l: '2', xl: '2', xxl: '2' },
    shoulderWidth: { xs: '40', s: '42', m: '44', l: '46', xl: '48', xxl: '50' }
  },
  oversized: {
    halfLength: { xs: '68', s: '70', m: '72', l: '74', xl: '76', xxl: '78' },
    chestWidth: { xs: '54', s: '56', m: '58', l: '61', xl: '64', xxl: '67' },
    bottomWidth: { xs: '49', s: '51', m: '53', l: '56', xl: '59', xxl: '62' },
    sleeveLength: { xs: '24', s: '25', m: '26', l: '27', xl: '28', xxl: '29' },
    armhole: { xs: '25', s: '26.5', m: '28', l: '29.5', xl: '31', xxl: '32.5' },
    sleeveOpening: { xs: '19', s: '19.5', m: '20', l: '20.5', xl: '21', xxl: '21.5' },
    neckOpening: { xs: '19', s: '19', m: '19.5', l: '20', xl: '20.5', xxl: '21' },
    neckDrop: { xs: '2', s: '2', m: '2', l: '2', xl: '2', xxl: '2' },
    shoulderWidth: { xs: '42', s: '44', m: '46', l: '48', xl: '50', xxl: '52' }
  },
  boxy: {
    halfLength: { xs: '66', s: '68', m: '70', l: '72', xl: '74', xxl: '76' },
    chestWidth: { xs: '56', s: '58', m: '60', l: '63', xl: '66', xxl: '69' },
    bottomWidth: { xs: '56', s: '58', m: '60', l: '63', xl: '66', xxl: '69' },
    sleeveLength: { xs: '20', s: '21', m: '22', l: '23', xl: '24', xxl: '25' },
    armhole: { xs: '26', s: '27.5', m: '29', l: '30.5', xl: '32', xxl: '33.5' },
    sleeveOpening: { xs: '20', s: '20.5', m: '21', l: '21.5', xl: '22', xxl: '22.5' },
    neckOpening: { xs: '19', s: '19', m: '19.5', l: '20', xl: '20.5', xxl: '21' },
    neckDrop: { xs: '2', s: '2', m: '2', l: '2', xl: '2', xxl: '2' },
    shoulderWidth: { xs: '48', s: '50', m: '52', l: '54', xl: '56', xxl: '58' }
  }
};
