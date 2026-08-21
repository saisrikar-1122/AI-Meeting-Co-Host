// document
// .getElementById("start")
// .onclick=function(){

// document.getElementById("status")
// .innerHTML="Status: Running";

// }



// document
// .getElementById("stop")
// .onclick=function(){

// document.getElementById("status")
// .innerHTML="Status: Stopped";

// }


document.getElementById("upload").onclick = async function(){

    const fileInput = document.getElementById("pdfFile");

    const file = fileInput.files[0];

    if(!file){
        alert("Select PDF first");
        return;
    }


    const formData = new FormData();

    formData.append(
        "file",
        file
    );


    const response = await fetch(
        "http://localhost:7341/upload_pdf",
        {
            method:"POST",
            body:formData
        }
    );


    const result = await response.json();


    document.getElementById("status").innerHTML =
    result.message;

};
document.getElementById("ask").onclick = async function(){

    const question =
    document.getElementById("question").value;


    const formData = new FormData();

    formData.append(
        "question",
        question
    );


    const response = await fetch(
        "http://localhost:7341/ask",
        {
            method:"POST",
            body:formData
        }
    );


    const data = await response.json();


    document.getElementById("answer").innerHTML =
    data.answer;

};