// Test helper - NOT used in production.
//
// Windows has no POSIX signals: child.kill('SIGTERM') there ends the process abruptly and
// server.js's SIGTERM handler never runs. So on Windows the test cannot "send" SIGTERM.
// This helper starts the REAL server.js and, when the test sends the message "shutdown"
// over the IPC channel, emits 'SIGTERM' inside the process. That runs the very same
// process.on('SIGTERM') handler that Linux hosting platforms trigger with a real signal.
process.on('message', message => {
  if (message === 'shutdown') process.emit('SIGTERM')
})

await import('../../server.js')
