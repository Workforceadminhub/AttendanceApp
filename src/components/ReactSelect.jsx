import React from "react";
import Select from "react-select";

// Map for assigning editorial status colors to attendance options
export const ATTENDANCE_COLORS = {
  Present: "#EFF3ED",
  Absent: "#F8E5E1",
  Online: "#EBF3FA",
  "Out of town/travelled": "#F8F1DE",
  Work: "#FBEFE9",
  Sick: "#EBF3FA",
  "Family issue": "#F8E5E1",
  "School exam": "#F3EEFA",
  "Not reachable": "#F0F0EB",
  Inactive: "#E5E5E0",
};

const ATTENDANCE_TEXT_COLORS = {
  Present: "#2F5127",
  Absent: "#A8311E",
  Online: "#1E4E79",
};

// Customize the styles for react-select. Built once at module level (one
// object per disabled/invalid/colorCoded state): the attendance page renders
// up to 100 of these selects, and new style objects every render forced
// react-select to redo its style work each time.
const makeStyles = (disabled, invalid = false, colorCoded = true) => ({
  control: (base, state) => ({
    ...base,
    minHeight: "36px",
    borderRadius: "8px",
    fontSize: "0.8125rem",
    backgroundColor: disabled ? "#F4F4EE" : "#FFFFFF",
    borderColor: invalid
      ? "#A8311E"
      : state.isFocused
      ? "#0A0E1A"
      : "#C7C7C2",
    boxShadow: invalid
      ? state.isFocused
        ? "0 0 0 3px rgba(168, 49, 30, 0.14)"
        : "0 0 0 1px #A8311E"
      : state.isFocused
      ? "0 0 0 3px rgba(10, 14, 26, 0.08)"
      : "none",
    "&:hover": {
      borderColor: invalid ? "#A8311E" : state.isFocused ? "#0A0E1A" : "#9A9A95",
    },
    cursor: disabled ? "not-allowed" : "text",
    transition: "border-color 150ms ease, box-shadow 150ms ease",
  }),
  valueContainer: (base) => ({
    ...base,
    padding: "2px 8px",
  }),
  placeholder: (base) => ({
    ...base,
    color: "#9A9A95",
    fontSize: "0.8125rem",
  }),
  input: (base) => ({
    ...base,
    color: "#0A0E1A",
    fontSize: "0.8125rem",
    margin: 0,
    padding: 0,
  }),
  indicatorSeparator: () => ({
    display: "none",
  }),
  dropdownIndicator: (base, state) => ({
    ...base,
    padding: "4px 6px",
    color: state.isFocused ? "#0A0E1A" : "#6B6B66",
    "&:hover": { color: "#0A0E1A" },
  }),
  clearIndicator: (base) => ({
    ...base,
    padding: "4px",
    color: "#9A9A95",
    "&:hover": { color: "#0A0E1A" },
  }),
  menu: (base) => ({
    ...base,
    zIndex: 999999,
    marginTop: "4px",
    borderRadius: "10px",
    border: "1px solid #E5E5E0",
    backgroundColor: "#FFFFFF",
    boxShadow:
      "0 10px 25px -5px rgba(10, 14, 26, 0.08), 0 4px 10px -4px rgba(10, 14, 26, 0.05)",
    overflow: "hidden",
  }),
  menuPortal: (base) => ({
    ...base,
    zIndex: 999999,
  }),
  menuList: (base) => ({
    ...base,
    maxHeight: "220px",
    overflowY: "auto",
    padding: "4px",
  }),
  option: (base, { data, isFocused, isSelected }) => {
    const statusBg = colorCoded ? ATTENDANCE_COLORS[data?.label] : undefined;
    const statusText = colorCoded ? ATTENDANCE_TEXT_COLORS[data?.label] : undefined;
    return {
      ...base,
      backgroundColor: isSelected
        ? statusBg || "#F0F0EB"
        : isFocused
        ? "#F4F4EE"
        : "#FFFFFF",
      color: statusText || "#0A0E1A",
      fontWeight: isSelected ? 600 : 400,
      fontSize: "0.8125rem",
      lineHeight: "1.25rem",
      padding: "7px 10px",
      borderRadius: "6px",
      margin: "1px 0",
      cursor: "pointer",
      "&:active": {
        backgroundColor: statusBg || "#E5E5E0",
      },
    };
  },
  singleValue: (base, { data }) => {
    const statusBg = colorCoded ? ATTENDANCE_COLORS[data?.label] : undefined;
    const statusText = colorCoded ? ATTENDANCE_TEXT_COLORS[data?.label] : undefined;
    return {
      ...base,
      backgroundColor: statusBg || "transparent",
      color: statusText || "#0A0E1A",
      borderRadius: statusBg ? "6px" : 0,
      padding: statusBg ? "2px 8px" : 0,
      fontSize: "0.8125rem",
      fontWeight: statusBg ? 500 : 400,
      maxWidth: "100%",
      width: statusBg ? "fit-content" : "auto",
    };
  },
});

const ENABLED_STYLES = makeStyles(false, false, true);
const INVALID_ENABLED_STYLES = makeStyles(false, true, true);
const DISABLED_STYLES = makeStyles(true, false, true);
const PLAIN_ENABLED_STYLES = makeStyles(false, false, false);
const PLAIN_INVALID_ENABLED_STYLES = makeStyles(false, true, false);
const PLAIN_DISABLED_STYLES = makeStyles(true, false, false);

export default function ReactSelectDropdown({
  title,
  options,
  onChange,
  defaultValue,
  value,
  placeholder,
  className = "w-full min-w-0 sm:w-44 md:w-52 lg:w-64 xl:w-64",
  disabled = false,
  isClearable = true,
  isSearchable = true,
  invalid = false,
  colorCoded = true,
  ariaDescribedBy,
  inputId,
}) {
  const styles = colorCoded
    ? disabled
      ? DISABLED_STYLES
      : invalid
      ? INVALID_ENABLED_STYLES
      : ENABLED_STYLES
    : disabled
    ? PLAIN_DISABLED_STYLES
    : invalid
    ? PLAIN_INVALID_ENABLED_STYLES
    : PLAIN_ENABLED_STYLES;

  return (
    <div className={className}>
      <Select
        inputId={inputId}
        options={options}
        onChange={(selectedOption) => onChange(selectedOption)}
        value={value}
        defaultValue={defaultValue}
        isDisabled={disabled}
        isSearchable={isSearchable}
        openMenuOnFocus={isSearchable}
        placeholder={placeholder || title}
        aria-label={title || placeholder}
        aria-invalid={invalid ? "true" : "false"}
        aria-describedby={ariaDescribedBy}
        noOptionsMessage={({ inputValue }) =>
          inputValue ? `No match for "${inputValue}"` : "No options"
        }
        styles={styles}
        isClearable={isClearable}
        menuPlacement="auto"
        menuPosition="fixed"
        menuPortalTarget={typeof document !== "undefined" ? document.body : null}
        maxMenuHeight={220}
      />
    </div>
  );
}
