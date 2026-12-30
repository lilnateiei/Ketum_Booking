export async function mayAccessConversation(user, conversation, hasPermission) {
  if (user.role === 'admin') return true;
  if (user.role === 'staff') return hasPermission(user, 'chat.manage');
  if (user.role === 'patient') return conversation.patient_id === user.id;
  if (user.role === 'doctor') return conversation.current_doctor_id === user.doctor_id;
  return false;
}

export async function mayListConversations(user, hasPermission) {
  if (user.role === 'doctor' || user.role === 'admin') return true;
  if (user.role === 'staff') return hasPermission(user, 'chat.manage');
  return false;
}
