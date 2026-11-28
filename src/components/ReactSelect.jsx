import React from "react";
import Select from "react-select";

// Map for assigning background colors to options
export const ATTENDANCE_COLORS = {
  Present: "#c6f6d5",
  Absent: "#fed7d7",
  Online: "#bee3f8",
  "Out of town/travelled": "#fefcbf",
  Work: "#fbd38d",
  Sick: "#c4f1f9",
  "Family issue": "#fbb6ce",
  "School exam": "#d6bcfa",
  "Not reachable": "#e2e8f0",
  Inactive: "#e2e2e2",
};

// Customize the styles for react-select. Built once at module level (one
// object per disabled/invalid/colorCoded state): the attendance page renders
// up to 100 of these selects, and new style objects every render forced
// react-select to redo its style work each time.
const makeStyles = (disabled, invalid = false, colorCoded = true) => ({
  control: (base, state) => ({
    ...base,
    borderRadius: "10px",
    backgroundColor: disabled ? "#fbfbfc" : "#ffffff",
    borderColor: invalid
      ? "#dc2626"
      : state.isFocused
      ? "#3182ce"
      : base.borderColor,
    boxShadow: invalid
      ? state.isFocused
        ? "0 0 0 2px rgba(220, 38, 38, 0.35)"
        : "0 0 0 1px #dc2626"
      : state.isFocused
      ? "0 0 0 2px rgba(66, 153, 225, 0.6)"
      : base.boxShadow,
    cursor: disabled ? "not-allowed" : "default",
  }),
  menu: (base) => ({
    ...base,
    zIndex: 999999,
    maxHeight: "220px",
    overflowY: "auto",
    borderRadius: "8px",
    boxShadow: "0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06)",
  }),
  menuPortal: (base) => ({
    ...base,
    zIndex: 999999,
  }),
  menuList: (base) => ({
    ...base,
    maxHeight: "200px",
    overflowY: "auto",
    padding: "4px",
  }),
  option: (base, { data, isFocused, isSelected }) => {
    const color = colorCoded ? ATTENDANCE_COLORS[data?.label] : undefined;
    return {
      ...base,
      backgroundColor: isSelected
        ? color || "#e2e8f0"
        : isFocused
        ? "#edf2f7"
        : color || "#ffffff",
      color: "#1a202c",
      width: isSelected ? "100%" : base.width,
      padding: "10px",
      borderRadius: "4px",
      margin: "2px 0",
      cursor: "pointer",
    };
  },
  singleValue: (base, { data }) => {
    const color = colorCoded ? ATTENDANCE_COLORS[data?.label] : undefined;
    return {
      ...base,
      backgroundColor: color,
      borderRadius: "8px",
      padding: color ? "4px 8px" : "2px 0",
      color: "#1a202c",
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
        placeholder={placeholder || title}
        aria-label={title || placeholder}
        aria-invalid={invalid ? "true" : "false"}
        aria-describedby={ariaDescribedBy}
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
