# From the repo root, run: zsh scripts/readme-shots.txt
# The commands use the local sample data. Keep the "Viewing as" menu closed.
# Dismiss the first-visit notice if it covers the feature. Check each PNG at full size.
set -e
HEIGHT=850 WAIT=9000 scripts/screenshots.sh home=/ # Film opening, both entrances and the finished anonymous card.
HEIGHT=1120 WAIT=9000 scripts/screenshots.sh student-work=/student/stu_omar-haddad # Omar's sample name card, tabs, sources and work with quote counts.
HEIGHT=1030 WAIT=9000 scripts/screenshots.sh student-preview=/student/stu_omar-haddad/preview # Before approval, the anonymous card and what stays hidden.
HEIGHT=1360 WAIT=12000 scripts/screenshots.sh shortlist=/startup/su_0vp7knl47d4y/roles/role_x269h01sgnmq # Phinity Labs' sample search narrows to two. Show the reasons for Candidate B.
HEIGHT=800 WAIT=9000 scripts/screenshots.sh learned=/startup/su_gnkler9z4tnt/learned # Letta's editable sample note and the separate proposed requirement.
HEIGHT=1060 WAIT=9000 scripts/screenshots.sh ocs=/ocs # Dashboard totals, the shortlist-to-hire funnel and both sides' answers.
