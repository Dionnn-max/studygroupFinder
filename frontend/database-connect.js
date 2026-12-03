/* Connect the existing Phase 1 pages to the Flask/MySQL backend. */

async function apiRequest(url, options) {
    var response = await fetch(url, options || {});
    var result = await response.json().catch(function () { return {}; });
    if (response.status === 401) {
        window.location.href = "login.html";
        throw new Error("Login required");
    }
    if (!response.ok) {
        throw new Error(result.error || "Request failed");
    }
    return result;
}

async function loadCurrentStudent() {
    var result = await apiRequest("/api/auth/me");
    return result.student;
}

/* Update the signed-in student's name on every page that has a userInfo area. */
async function updateSidebarUser() {
    var student = await loadCurrentStudent();
    var userInfo = document.getElementById("userInfo");
    var welcome = document.getElementById("welcome");

    if (userInfo) {
        userInfo.innerHTML =
            student.first_name + " " + student.last_name +
            " &middot; " + (student.major || "Major not set");
    }

    if (welcome) {
        welcome.innerText = "Welcome back, " + student.first_name;
    }

    return student;
}

function connectLogoutLinks() {
    var links = document.querySelectorAll('.user-info a[href="login.html"]');
    for (var i = 0; i < links.length; i++) {
        links[i].addEventListener("click", async function (event) {
            event.preventDefault();
            await fetch("/api/auth/logout", { method: "POST" });
            window.location.href = "login.html";
        });
    }
}

async function connectMyCourses() {
    var allResult = await apiRequest("/api/courses");
    var mineResult = await apiRequest("/api/my-courses");
    var student = await loadCurrentStudent();

    coursesData.student = student;
    coursesData.allCourses = allResult.courses;
    coursesData.myCourses = mineResult.courses;

    document.getElementById("userInfo").innerHTML =
        student.first_name + " " + student.last_name + " &middot; " + (student.major || "Major not set");

    select.innerHTML = '<option value="">Search and select an SDSU course</option>';
    for (var i = 0; i < coursesData.allCourses.length; i++) {
        var course = coursesData.allCourses[i];
        select.innerHTML += '<option value="' + course.course_id + '">' +
            course.course_code + " " + course.course_name + "</option>";
    }
    showCourses();

    window.addCourse = async function () {
        var error = document.getElementById("error");
        error.innerText = "";
        if (!select.value) {
            error.innerText = "Pick a course first";
            return;
        }
        try {
            await apiRequest("/api/my-courses", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ course_id: Number(select.value) })
            });
            var refreshed = await apiRequest("/api/my-courses");
            coursesData.myCourses = refreshed.courses;
            select.value = "";
            showCourses();
        } catch (errorObject) {
            error.innerText = errorObject.message;
        }
    };

    window.removeCourse = async function (courseId) {
        try {
            await apiRequest("/api/my-courses/" + courseId, { method: "DELETE" });
            var refreshed = await apiRequest("/api/my-courses");
            coursesData.myCourses = refreshed.courses;
            showCourses();
        } catch (errorObject) {
            document.getElementById("error").innerText = errorObject.message;
        }
    };
}

async function connectCreateGroup() {
    var courseResult = await apiRequest("/api/courses");
    var student = await loadCurrentStudent();
    var editId = new URLSearchParams(window.location.search).get("edit");
    createData.student = student;
    createData.allCourses = courseResult.courses;

    document.getElementById("userInfo").innerHTML =
        student.first_name + " " + student.last_name + " &middot; " + (student.major || "Major not set");

    var courseSelect = document.getElementById("course");
    courseSelect.innerHTML = "";
    for (var i = 0; i < createData.allCourses.length; i++) {
        var course = createData.allCourses[i];
        courseSelect.innerHTML += '<option value="' + course.course_id + '">' +
            course.course_code + " " + course.course_name + "</option>";
    }

    if (editId) {
        var existingResult = await apiRequest("/api/groups/" + editId);
        var existing = existingResult.group;
        if (!existing.is_leader) {
            throw new Error("Only the group leader can edit this group.");
        }
        document.querySelector(".main h1").innerText = "Edit Study Group";
        document.querySelector(".create-btn").innerHTML = "&#9679; &nbsp;Save Changes";
        courseSelect.value = String(existing.course_id);
        document.getElementById("description").value = existing.description || "";
        document.getElementById("capacity").value = String(existing.maximum_capacity);
        document.getElementById("majorPref").value = existing.major_preference;
        document.getElementById("genderPref").value = existing.gender_preference;
        document.getElementById("studyHabit").value = existing.study_style;
        newGroup.access_type = existing.admission_type;
        newGroup.meeting_format = existing.meeting_format;
        newGroup.days = existing.meeting_times.map(function (meeting) { return meeting.day_of_week; });
        if (existing.meeting_times.length > 0) {
            document.getElementById("startTime").value = existing.meeting_times[0].start_time;
            document.getElementById("endTime").value = existing.meeting_times[0].end_time;
        }
        if (existing.meeting_format === "online") {
            document.getElementById("meetingLink").value = existing.meeting_location || "";
        } else {
            document.getElementById("location").value = existing.meeting_location || "";
        }
        setSelectedOption("accessOptions", existing.admission_type);
        setSelectedOption("formatOptions", existing.meeting_format);
        pickFormat(document.querySelector('#formatOptions .selected'), existing.meeting_format);
        showDays();
    }
    updateName();

    window.createGroup = async function () {
        var course = getCourse(courseSelect.value);
        var start = document.getElementById("startTime").value;
        var end = document.getElementById("endTime").value;
        var location = document.getElementById("location").value.trim();
        var link = document.getElementById("meetingLink").value.trim();

        if (!course || newGroup.days.length === 0) {
            showMessage("Choose a course and at least one meeting day.", "error");
            return;
        }
        if (end <= start) {
            showMessage("End time must be after the start time.", "error");
            return;
        }
        if (newGroup.meeting_format !== "online" && !location) {
            showMessage("Add a meeting location.", "error");
            return;
        }
        if (newGroup.meeting_format === "online" && !link) {
            showMessage("Add the online meeting link.", "error");
            return;
        }

        var meetingLocation = newGroup.meeting_format === "online" ? link : location;
        if (newGroup.meeting_format === "hybrid" && link) {
            meetingLocation = location + " + " + link;
        }
        var meetingTimes = newGroup.days.map(function (day) {
            return { day_of_week: day, start_time: start, end_time: end };
        });

        try {
            var result = await apiRequest(editId ? "/api/groups/" + editId : "/api/groups", {
                method: editId ? "PUT" : "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    course_id: Number(course.course_id),
                    group_name: course.course_code + " Study Group",
                    description: document.getElementById("description").value.trim(),
                    meeting_format: newGroup.meeting_format,
                    meeting_location: meetingLocation,
                    maximum_capacity: Number(document.getElementById("capacity").value),
                    admission_type: newGroup.access_type,
                    major_preference: document.getElementById("majorPref").value,
                    gender_preference: document.getElementById("genderPref").value,
                    study_style: document.getElementById("studyHabit").value,
                    meeting_times: meetingTimes
                })
            });
            showMessage(editId ? "Changes saved to the database." : "Group saved successfully.", "success");
            setTimeout(function () {
                window.location.href = editId
                    ? "manage-group.html?id=" + result.group_id
                    : "group-details.html?id=" + result.group_id;
            }, 600);
        } catch (errorObject) {
            showMessage(errorObject.message, "error");
        }
    };
}

function setSelectedOption(containerId, value) {
    var buttons = document.getElementById(containerId).children;
    for (var i = 0; i < buttons.length; i++) {
        var action = buttons[i].getAttribute("onclick") || "";
        buttons[i].className = action.indexOf("'" + value + "'") !== -1 ? "option selected" : "option";
    }
}

async function connectFindGroups() {
    var result = await apiRequest("/api/groups" + window.location.search);
    var student = await loadCurrentStudent();
    groupsData.student = student;
    groupsData.groups = result.groups.map(function (group) {
        group.study_style = group.study_style || "Open study group";
        group.approval_required = group.admission_type === "approval_required";
        return group;
    });
    document.getElementById("userInfo").innerHTML =
        student.first_name + " " + student.last_name + " &middot; " + (student.major || "Major not set");
    showGroups();
    searchGroups();
}

async function connectGroupDetails() {
    var id = new URLSearchParams(window.location.search).get("id");
    if (!id) {
        document.getElementById("message").innerText = "Missing group ID.";
        return;
    }
    var result = await apiRequest("/api/groups/" + id);
    var student = await loadCurrentStudent();
    group = result.group;
    group.tagline = group.description || "Study together and prepare for class.";
    group.study_style = group.study_style || "Open study group";
    group.major_preference = group.major_preference || "Any major welcome";
    group.gender_preference = group.gender_preference || "No gender preference";
    groupData = { student: student, groups: [group] };
    document.getElementById("userInfo").innerHTML =
        student.first_name + " " + student.last_name + " &middot; " + (student.major || "Major not set");
    showGroup();
    updateGroupActionState();

    window.joinOrLeave = async function () {
        var message = document.getElementById("message");
        try {
            if (isMember()) {
                if (student.student_id === group.leader_id) {
                    message.innerText = "The group leader cannot leave. Delete the group instead.";
                    return;
                }
                await apiRequest("/api/groups/" + group.group_id + "/leave", { method: "DELETE" });
                message.innerText = "You left the group.";
            } else {
                var joinResult = await apiRequest("/api/groups/" + group.group_id + "/join", { method: "POST" });
                message.innerText = joinResult.request_status === "pending"
                    ? "Your join request was sent."
                    : "You joined the group.";
            }
            var refreshed = await apiRequest("/api/groups/" + group.group_id);
            group = refreshed.group;
            group.tagline = group.description || "Study together and prepare for class.";
            group.study_style = group.study_style || "Open study group";
            group.major_preference = group.major_preference || "Any major welcome";
            group.gender_preference = group.gender_preference || "No gender preference";
            groupData.groups = [group];
            showGroup();
            updateGroupActionState();
        } catch (errorObject) {
            message.innerText = errorObject.message;
        }
    };
}

function updateGroupActionState() {
    var joinBtn = document.getElementById("joinBtn");
    var statusBadge = document.getElementById("statusBadge");
    var capacityText = document.getElementById("capacityText");
    if (!joinBtn || !group) return;

    if (group.status === "closed") {
        statusBadge.className = "badge red";
        statusBadge.innerText = "Closed";
        capacityText.innerText = "This group is closed and no longer accepts members.";
        joinBtn.innerText = "Group Closed";
        joinBtn.disabled = true;
    } else if (!group.is_member && group.join_request_status === "pending") {
        statusBadge.className = "badge yellow";
        statusBadge.innerText = "Pending";
        capacityText.innerText = "The group leader is reviewing your request.";
        joinBtn.innerText = "Request Pending";
        joinBtn.disabled = true;
    } else if (!group.is_member && group.admission_type === "approval_required") {
        capacityText.innerText = "The group leader must approve your request.";
        joinBtn.innerText = "Request to Join";
    } else if (!group.is_member && group.admission_type === "invite_only") {
        statusBadge.className = "badge yellow";
        statusBadge.innerText = "Invite Only";
        capacityText.innerText = "Only invited students may join this group.";
        joinBtn.innerText = "Invite Only";
        joinBtn.disabled = true;
    } else if (!group.is_member) {
        capacityText.innerText = "You can join this open group immediately.";
        joinBtn.innerText = "Join Group";
    }
}

async function connectMyGroups() {
    var result = await apiRequest("/api/my-groups");
    var student = await loadCurrentStudent();
    myGroupsData.student = student;
    myGroupsData.groups = result.groups;
    document.getElementById("userInfo").innerHTML =
        student.first_name + " " + student.last_name + " &middot; " + (student.major || "Major not set");
    showNextUp();
    showGroups();
}

async function connectProfile() {
    var student = await loadCurrentStudent();
    var courses = await apiRequest("/api/my-courses");
    var groups = await apiRequest("/api/my-groups");
    profileData.student = student;
    profileData.course_ids = courses.courses.map(function (course) { return course.course_id; });
    profileData.group_ids = groups.groups.map(function (groupItem) { return groupItem.group_id; });
    resetForm();
    showSummary();

    window.saveProfile = async function () {
        var fullName = document.getElementById("fullName").value.trim().split(/\s+/);
        if (fullName.length < 2) {
            showMessage("Enter your first and last name.", "error");
            return;
        }
        try {
            await apiRequest("/api/profile", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    first_name: fullName[0],
                    last_name: fullName.slice(1).join(" "),
                    email: document.getElementById("email").value.trim(),
                    date_of_birth: document.getElementById("dateOfBirth").value,
                    gender: student.gender,
                    major: document.getElementById("major").value,
                    phone_number: document.getElementById("phone").value.trim()
                })
            });
            profileData.student = await loadCurrentStudent();
            resetForm();
            showSummary();
            showMessage("Profile saved to the database.", "success");
        } catch (errorObject) {
            showMessage(errorObject.message, "error");
        }
    };
}

async function connectDashboard() {
    dashboardData = await apiRequest("/api/dashboard");
    var studentData = dashboardData.student;
    var coursesDataList = dashboardData.courses;
    var myGroupsList = dashboardData.myGroups;
    var pendingList = dashboardData.pendingRequests;
    var suggestedList = dashboardData.suggestedGroups;
    var meetingCount = 0;
    var i;

    for (i = 0; i < myGroupsList.length; i++) {
        meetingCount += myGroupsList[i].meeting_times.length;
    }
    document.getElementById("userInfo").innerHTML = studentData.first_name + " " + studentData.last_name +
        " &middot; " + (studentData.major || "Major not set");
    document.getElementById("welcome").innerText = "Welcome back, " + studentData.first_name;
    document.getElementById("subtitle").innerText = meetingCount === 1
        ? "1 group meeting is coming up this week."
        : meetingCount + " group meetings are coming up this week.";

    var codes = [];
    var courseNames = [];
    for (i = 0; i < coursesDataList.length; i++) {
        codes.push(coursesDataList[i].course_code);
        courseNames.push(coursesDataList[i].course_code + " " + coursesDataList[i].course_name);
    }
    document.getElementById("courseCount").innerText = coursesDataList.length === 1 ? "1 Active course" : coursesDataList.length + " Active courses";
    document.getElementById("courseCodes").innerHTML = codes.join(" &middot; ") || "No courses yet";
    document.getElementById("courseList").innerHTML = courseNames.join(" &middot; ") || "Add a course to get started.";
    document.getElementById("groupCount").innerText = myGroupsList.length === 1 ? "1 Study group" : myGroupsList.length + " Study groups";
    document.getElementById("meetingNote").innerText = meetingCount === 1 ? "One upcoming meeting this week" : meetingCount + " upcoming meetings this week";

    var requestNames = [];
    for (i = 0; i < pendingList.length; i++) {
        requestNames.push(pendingList[i].group_name + " &middot; " + pendingList[i].course_code);
    }
    document.getElementById("requestCount").innerText = pendingList.length === 1 ? "1 Pending request" : pendingList.length + " Pending requests";
    document.getElementById("requestNames").innerHTML = requestNames.join(" &middot; ") || "No pending requests";

    var html = "";
    for (i = 0; i < myGroupsList.length; i++) {
        var myGroup = myGroupsList[i];
        var myWhen = databaseMeetingText(myGroup);
        html += '<p>' + escapeHtml(myGroup.group_name) + ' &middot; ' + escapeHtml(myGroup.course_name) +
            ' &middot; ' + myWhen + ' &middot; ' + escapeHtml(myGroup.meeting_location || "Location TBD") +
            ' &middot; ' + myGroup.member_count + '/' + myGroup.maximum_capacity + '</p>' +
            '<a href="group-details.html?id=' + myGroup.group_id + '" class="btn">View Group</a>';
    }
    document.getElementById("myGroupList").innerHTML = html || '<p>You have not joined a study group yet.</p>';
    var badge = document.getElementById("myGroupBadge");
    badge.style.display = myGroupsList.length ? "inline" : "none";
    if (myGroupsList.length) {
        badge.className = "badge green";
        badge.innerText = "Active";
    }

    html = "";
    for (i = 0; i < pendingList.length; i++) {
        html += '<p>' + escapeHtml(pendingList[i].group_name) + ' &middot; ' +
            escapeHtml(pendingList[i].course_name) + ' &middot; Requested ' +
            formatDatabaseDate(pendingList[i].requested_at) + '</p>';
    }
    document.getElementById("requestList").innerHTML = html || '<p>No pending join requests.</p>';

    html = "";
    for (i = 0; i < suggestedList.length; i++) {
        var suggestion = suggestedList[i];
        var suggestionBadge = suggestion.admission_type === "approval_required"
            ? '<span class="badge yellow">Approval Required</span>'
            : '<span class="badge blue">' + suggestion.match_percent + '% match</span>';
        html += '<div class="card"><div class="card-top"><h3>' + escapeHtml(suggestion.group_name) +
            '</h3>' + suggestionBadge + '</div><p>' + escapeHtml(suggestion.course_name) + ' &middot; ' +
            databaseMeetingText(suggestion) + ' &middot; ' + formatMeetingName(suggestion.meeting_format) +
            ' &middot; ' + suggestion.member_count + '/' + suggestion.maximum_capacity + '</p>' +
            '<a href="group-details.html?id=' + suggestion.group_id + '" class="btn">View Details</a></div>';
    }
    document.getElementById("suggestedList").innerHTML = html || '<div class="card"><p>No additional groups are available right now.</p></div>';
}

async function connectJoinRequests() {
    var result = await apiRequest("/api/join-requests");
    requestsData.student = await loadCurrentStudent();
    requestsData.groups = result.groups;
    requestsData.requests = result.requests;
    errorRequest = null;
    showRequests();
    showDecisions();

    window.decide = async function (requestId, status) {
        errorRequest = null;
        try {
            await apiRequest("/api/join-requests/" + requestId, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ status: status })
            });
            var refreshed = await apiRequest("/api/join-requests");
            requestsData.groups = refreshed.groups;
            requestsData.requests = refreshed.requests;
            showRequests();
            showDecisions();
        } catch (errorObject) {
            errorRequest = requestId;
            showRequests();
            var matchingError = document.querySelector(".request + .error");
            if (matchingError) matchingError.innerText = errorObject.message;
        }
    };
}

async function connectManageGroup() {
    var id = new URLSearchParams(window.location.search).get("id");
    if (!id) throw new Error("Missing group ID.");
    var result = await apiRequest("/api/groups/" + id);
    var student = await loadCurrentStudent();
    group = result.group;
    group.is_closed = group.status === "closed";
    manageData.student = student;
    manageData.groups = [group];
    document.getElementById("userInfo").innerHTML = student.first_name + " " + student.last_name +
        " &middot; " + (student.major || "Major not set");

    if (!group.is_leader) {
        document.getElementById("leaderView").style.display = "none";
        document.getElementById("editBtn").style.display = "none";
        document.getElementById("notLeader").style.display = "block";
        return;
    }
    document.getElementById("leaderView").style.display = "block";
    document.getElementById("notLeader").style.display = "none";
    document.getElementById("editBtn").href = "create-group.html?edit=" + group.group_id;
    document.getElementById("closeBtn").style.display = group.is_closed ? "none" : "inline-block";
    showSummary();
    showMembers();

    window.removeMember = async function (studentId) {
        var member = group.members.find(function (item) { return item.student_id === studentId; });
        try {
            await apiRequest("/api/groups/" + group.group_id + "/members/" + studentId, { method: "DELETE" });
            await reloadManagedGroup();
            var notice = document.getElementById("notice");
            notice.innerHTML = "<b>&#10003; Member removed</b>" +
                escapeHtml(member ? member.first_name + " " + member.last_name : "The student") +
                " was removed from the group.";
            notice.style.display = "block";
        } catch (errorObject) {
            showManageError(errorObject.message);
        }
    };

    window.closeGroup = async function () {
        try {
            await apiRequest("/api/groups/" + group.group_id + "/close", { method: "POST" });
            hideCloseConfirm();
            await reloadManagedGroup();
            document.getElementById("closeBtn").style.display = "none";
            var notice = document.getElementById("notice");
            notice.innerHTML = "<b>Group closed</b>" + escapeHtml(group.group_name) +
                " is closed. No one new can join.";
            notice.style.display = "block";
        } catch (errorObject) {
            showManageError(errorObject.message);
        }
    };

    async function reloadManagedGroup() {
        var refreshed = await apiRequest("/api/groups/" + id);
        group = refreshed.group;
        group.is_closed = group.status === "closed";
        manageData.groups = [group];
        removingId = null;
        showSummary();
        showMembers();
    }

    function showManageError(message) {
        var notice = document.getElementById("notice");
        notice.innerHTML = "<b>Unable to save</b>" + escapeHtml(message);
        notice.style.display = "block";
    }
}

function escapeHtml(value) {
    return String(value == null ? "" : value)
        .replace(/&/g, "&amp;").replace(/</g, "&lt;")
        .replace(/>/g, "&gt;").replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

function formatDatabaseDate(value) {
    if (!value) return "";
    var datePart = String(value).split("T")[0].split(" ")[0];
    var parts = datePart.split("-");
    var names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    return names[Number(parts[1]) - 1] + " " + Number(parts[2]);
}

function formatClock(value) {
    if (!value) return "Time TBD";
    var parts = value.split(":");
    var hour = Number(parts[0]);
    var suffix = hour >= 12 ? "PM" : "AM";
    hour = hour % 12 || 12;
    return hour + ":" + parts[1] + " " + suffix;
}

function databaseMeetingText(groupItem) {
    if (!groupItem.meeting_times || !groupItem.meeting_times.length) return "Schedule TBD";
    return groupItem.meeting_times.map(function (meeting) {
        return meeting.day_of_week.charAt(0).toUpperCase() + meeting.day_of_week.slice(1, 3) +
            " " + formatClock(meeting.start_time);
    }).join(" &middot; ");
}

function formatMeetingName(value) {
    if (value === "in_person") return "In person";
    if (value === "online") return "Online";
    if (value === "hybrid") return "Hybrid";
    return value || "";
}

document.addEventListener("DOMContentLoaded", async function () {
    connectLogoutLinks();
    var page = window.location.pathname.split("/").pop();
    try {
        await updateSidebarUser();

        if (page === "dashboard.html" || page === "") await connectDashboard();
        if (page === "my-courses.html") await connectMyCourses();
        if (page === "create-group.html") await connectCreateGroup();
        if (page === "find-groups.html") await connectFindGroups();
        if (page === "group-details.html") await connectGroupDetails();
        if (page === "my-groups.html") await connectMyGroups();
        if (page === "profile.html") await connectProfile();
        if (page === "join-requests.html") await connectJoinRequests();
        if (page === "manage-group.html") await connectManageGroup();
    } catch (errorObject) {
        console.error(errorObject);
    } finally {
        document.documentElement.classList.remove("live-data-loading");
    }
});
