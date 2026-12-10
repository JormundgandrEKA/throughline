"""Throughline's readers: pasted text -> a request's details and its eligibility rules, by fixed rules. Nothing leaves the computer.

criteria.py          eligibility text -> criteria with section, direction, categories and limits
protocol_section.py  a whole protocol or synopsis -> the eligibility section
textclean.py         registry and pasted markup -> plain text
criteria.py, protocol_section.py and textclean.py come from an earlier eligibility-reading project and are kept close to it.
In that project's checks the reader got requires/excludes right about 93-95% of the time and limits about 92-95%; kinds of rule
matched exactly only about half the time, and the section finder tends to run long. Throughline shows everything read for the user to check.
request.py is Throughline's own: it reads a request's numbers and maps the criteria reader's categories onto Throughline's kinds of rule.
"""
