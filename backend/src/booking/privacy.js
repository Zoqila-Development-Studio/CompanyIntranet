// MRBS 1.13.2 edit_entry_handler.php:376-383. Existing native rooms keep
// their privacy choice until an administrator explicitly disables it.
function storedPrivacy(policy, submitted, manager = false) {
  if (policy.privateEnabled === false)
    return policy.privateMandatory ? !!policy.privateDefault : false;
  if (policy.privateMandatory && !manager) return !!policy.privateDefault;
  return !!(submitted ?? policy.privateDefault);
}

// An area/room override changes presentation without destroying the stored
// choice. It never supplies the separate native permission to read details.
function effectivePrivacy(stored, policy) {
  if (policy.privateOverride === "private") return true;
  if (policy.privateOverride === "public") return false;
  return !!stored;
}

module.exports = { storedPrivacy, effectivePrivacy };
